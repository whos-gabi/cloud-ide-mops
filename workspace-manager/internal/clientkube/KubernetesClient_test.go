package clientkube

import (
	"context"
	"strings"
	"testing"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes/fake"
	"k8s.io/client-go/rest"
)

func TestGetReadyWorkspacePodFindsReadyPodForWorkspace(t *testing.T) {
	clientset := fake.NewClientset(
		testWorkspacePod("ws-1-pending", "ws-1", corev1.PodPending, false),
		testWorkspacePod("ws-2-ready", "ws-2", corev1.PodRunning, true),
		testWorkspacePod("ws-1-ready", "ws-1", corev1.PodRunning, true),
	)
	client, err := NewKubernetesClient(clientset, &rest.Config{})
	if err != nil {
		t.Fatalf("create Kubernetes client: %v", err)
	}

	pod, err := client.GetReadyWorkspacePod(context.Background(), "cloud-ide", "ws-1")
	if err != nil {
		t.Fatalf("get ready workspace pod: %v", err)
	}
	if pod.Name != "ws-1-ready" {
		t.Fatalf("expected pod %q, got %q", "ws-1-ready", pod.Name)
	}
}

func TestGetReadyWorkspacePodErrorsWhenWorkspaceHasNoReadyPod(t *testing.T) {
	clientset := fake.NewClientset(
		testWorkspacePod("ws-1-pending", "ws-1", corev1.PodPending, false),
	)
	client, err := NewKubernetesClient(clientset, &rest.Config{})
	if err != nil {
		t.Fatalf("create Kubernetes client: %v", err)
	}

	_, err = client.GetReadyWorkspacePod(context.Background(), "cloud-ide", "ws-1")
	if err == nil || !strings.Contains(err.Error(), "no ready pod") {
		t.Fatalf("expected no-ready-pod error, got %v", err)
	}
}

func testWorkspacePod(name, workspaceID string, phase corev1.PodPhase, ready bool) *corev1.Pod {
	conditionStatus := corev1.ConditionFalse
	if ready {
		conditionStatus = corev1.ConditionTrue
	}

	return &corev1.Pod{
		ObjectMeta: metav1.ObjectMeta{
			Name:      name,
			Namespace: "cloud-ide",
			Labels:    map[string]string{"workspace-id": workspaceID},
		},
		Status: corev1.PodStatus{
			Phase: phase,
			Conditions: []corev1.PodCondition{{
				Type:   corev1.PodReady,
				Status: conditionStatus,
			}},
		},
	}
}
