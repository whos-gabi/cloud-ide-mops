package terminal

import (
	"context"
	"io"
	"log"
	"net/http"
	"sync"

	"github.com/go-chi/chi/v5"
	"github.com/gorilla/websocket"
	"github.com/whos-gabi/cloud-ide-mops/workspace-manager/internal/clientkube"
)

type ReadResult struct {
	MessageType int
	Message     []byte
	Err         error
}

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func readInput(ctx context.Context, conn *websocket.Conn, inputChan chan<- ReadResult) {

	defer close(inputChan)

	for {

		messageType, message, err := conn.ReadMessage()

		if err != nil {
			select {
			case inputChan <- ReadResult{Err: err}:
			case <-ctx.Done():
			}
			return
		}

		select {
		case inputChan <- ReadResult{
			MessageType: messageType,
			Message:     message,
		}:
		case <-ctx.Done():
			return
		}
	}

}

func interactiveShell(
	ctx context.Context,
	k8s *clientkube.KubernetesClient,
	namespace string,
	podName string,
	inputChan <-chan ReadResult,
	outputChan chan<- []byte,
) error {

	//shell kubernetes in care se executa comenzile

	stdinReader, stdinWriter := io.Pipe()
	stdoutReader, stdoutWriter := io.Pipe()

	defer stdinReader.Close()
	defer stdoutReader.Close()

	//inputchan -> stdin
	go func() {
		defer stdinWriter.Close()

		for input := range inputChan {
			if input.Err != nil {
				return
			}

			_, err := stdinWriter.Write(input.Message)
			if err != nil {
				return
			}
		}
	}()

	//stdout -> outchan
	outputDone := make(chan struct{})

	go func() {
		defer close(outputDone)

		buffer := make([]byte, 4096)

		for {
			n, err := stdoutReader.Read(buffer)

			if n > 0 {
				chunk := append([]byte(nil), buffer[:n]...)
				select {
				case outputChan <- chunk:
				case <-ctx.Done():
					return
				}
			}

			if err != nil {
				return
			}
		}
	}()

	err := k8s.ExecTerminal(
		ctx,
		namespace,
		podName,
		"workspace-runtime",
		stdinReader,
		stdoutWriter,
	)

	stdoutWriter.Close()
	<-outputDone

	close(outputChan)

	return err
}

func writeOutput(conn *websocket.Conn, outputChan <-chan []byte) error {

	for output := range outputChan {
		err := conn.WriteMessage(websocket.TextMessage, output)
		if err != nil {
			return err
		}
	}

	return nil
}

func NewHandler(k8s *clientkube.KubernetesClient, namespace string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		workspaceID := chi.URLParam(r, "workspaceID")
		pod, err := k8s.GetReadyWorkspacePod(r.Context(), namespace, workspaceID)
		if err != nil {
			log.Printf("cannot open terminal for workspace %q: %v", workspaceID, err)
			http.Error(w, "workspace pod is not ready", http.StatusServiceUnavailable)
			return
		}

		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Printf("upgrade terminal websocket: %v", err)
			return
		}
		defer conn.Close()

		ctx, cancel := context.WithCancel(r.Context())
		defer cancel()

		var closeOnce sync.Once
		closeConnection := func() {
			closeOnce.Do(func() {
				_ = conn.Close()
			})
		}

		inputChan := make(chan ReadResult)
		outputChan := make(chan []byte)

		var wg sync.WaitGroup
		wg.Add(3)

		go func() {
			defer wg.Done()
			readInput(ctx, conn, inputChan)
		}()

		go func() {
			defer wg.Done()
			err := interactiveShell(ctx, k8s, namespace, pod.Name, inputChan, outputChan)
			cancel()
			closeConnection()
			if err != nil {
				log.Printf("workspace terminal failed for %q: %v", workspaceID, err)
			}
		}()

		go func() {
			defer wg.Done()
			if err := writeOutput(conn, outputChan); err != nil {
				log.Printf("write terminal output for %q: %v", workspaceID, err)
				cancel()
				closeConnection()
			}
		}()

		wg.Wait()
	}
}
