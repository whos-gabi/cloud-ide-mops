package clientkube

import (
	"context"
	"errors"
	"fmt"
	"io"

	appsv1 "k8s.io/api/apps/v1"
	autoscalingv1 "k8s.io/api/autoscaling/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/labels"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/scheme"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/remotecommand"
)

type KubernetesClient struct {
	clientset kubernetes.Interface
	config    *rest.Config
}

// Takes the interface, so tests can pass k8s.io/client-go/kubernetes/fake.
func NewKubernetesClient(clientset kubernetes.Interface, config *rest.Config) (*KubernetesClient, error) {
	if clientset == nil {
		return nil, errors.New("kubernetes clientset cannot be nil")
	}

	return &KubernetesClient{clientset: clientset, config: config}, nil
}

func (k *KubernetesClient) GetReadyWorkspacePod(
	ctx context.Context,
	namespace string,
	workspaceID string,
) (*corev1.Pod, error) {
	selector := labels.Set{"workspace-id": workspaceID}.AsSelector().String()
	pods, err := k.clientset.CoreV1().Pods(namespace).List(ctx, metav1.ListOptions{
		LabelSelector: selector,
	})
	if err != nil {
		return nil, fmt.Errorf("list pods for workspace %q: %w", workspaceID, err)
	}

	for i := range pods.Items {
		pod := &pods.Items[i]
		if pod.Status.Phase != corev1.PodRunning {
			continue
		}
		for _, condition := range pod.Status.Conditions {
			if condition.Type == corev1.PodReady && condition.Status == corev1.ConditionTrue {
				return pod, nil
			}
		}
	}

	return nil, fmt.Errorf("no ready pod found for workspace %q", workspaceID)
}

func (k *KubernetesClient) CreateDeployment(
	ctx context.Context,
	namespace string,
	deployment *appsv1.Deployment,
) (*appsv1.Deployment, error) {
	if deployment == nil {
		return nil, errors.New("deployment cannot be nil")
	}

	return k.clientset.AppsV1().
		Deployments(namespace).
		Create(ctx, deployment, metav1.CreateOptions{})
}

func (k *KubernetesClient) GetDeployment(
	ctx context.Context,
	namespace string,
	name string,
) (*appsv1.Deployment, error) {
	return k.clientset.AppsV1().
		Deployments(namespace).
		Get(ctx, name, metav1.GetOptions{})
}

func (k *KubernetesClient) UpdateDeployment(
	ctx context.Context,
	namespace string,
	deployment *appsv1.Deployment,
) (*appsv1.Deployment, error) {
	if deployment == nil {
		return nil, errors.New("deployment cannot be nil")
	}

	return k.clientset.AppsV1().
		Deployments(namespace).
		Update(ctx, deployment, metav1.UpdateOptions{})
}

func (k *KubernetesClient) ScaleDeployment(
	ctx context.Context,
	namespace string,
	name string,
	replicas int32,
) error {
	if replicas < 0 {
		return errors.New("replicas cannot be negative")
	}

	scale, err := k.clientset.AppsV1().
		Deployments(namespace).
		GetScale(ctx, name, metav1.GetOptions{})
	if err != nil {
		return err
	}

	scale.Spec.Replicas = replicas
	// Unconditional: the Deployment controller updates the object's status all
	// the time, and an update pinned to the version read above would then fail
	// with a 409 Conflict (e.g. two starts at once, or a start right after create).
	scale.ResourceVersion = ""

	_, err = k.clientset.AppsV1().
		Deployments(namespace).
		UpdateScale(ctx, name, &autoscalingv1.Scale{
			ObjectMeta: scale.ObjectMeta,
			Spec:       scale.Spec,
			Status:     scale.Status,
		}, metav1.UpdateOptions{})
	return err
}

func (k *KubernetesClient) DeleteDeployment(
	ctx context.Context,
	namespace string,
	name string,
) error {
	return k.clientset.AppsV1().
		Deployments(namespace).
		Delete(ctx, name, metav1.DeleteOptions{})
}

func (k *KubernetesClient) CreatePVC(
	ctx context.Context,
	namespace string,
	pvc *corev1.PersistentVolumeClaim,
) (*corev1.PersistentVolumeClaim, error) {
	if pvc == nil {
		return nil, errors.New("persistent volume claim cannot be nil")
	}

	return k.clientset.CoreV1().
		PersistentVolumeClaims(namespace).
		Create(ctx, pvc, metav1.CreateOptions{})
}

func (k *KubernetesClient) GetPVC(
	ctx context.Context,
	namespace string,
	name string,
) (*corev1.PersistentVolumeClaim, error) {
	return k.clientset.CoreV1().
		PersistentVolumeClaims(namespace).
		Get(ctx, name, metav1.GetOptions{})
}

func (k *KubernetesClient) UpdatePVC(
	ctx context.Context,
	namespace string,
	pvc *corev1.PersistentVolumeClaim,
) (*corev1.PersistentVolumeClaim, error) {
	if pvc == nil {
		return nil, errors.New("persistent volume claim cannot be nil")
	}

	return k.clientset.CoreV1().
		PersistentVolumeClaims(namespace).
		Update(ctx, pvc, metav1.UpdateOptions{})
}

func (k *KubernetesClient) DeletePVC(
	ctx context.Context,
	namespace string,
	name string,
) error {
	return k.clientset.CoreV1().
		PersistentVolumeClaims(namespace).
		Delete(ctx, name, metav1.DeleteOptions{})
}

func (k *KubernetesClient) CreateService(
	ctx context.Context,
	namespace string,
	service *corev1.Service,
) (*corev1.Service, error) {
	if service == nil {
		return nil, errors.New("service cannot be nil")
	}

	return k.clientset.CoreV1().
		Services(namespace).
		Create(ctx, service, metav1.CreateOptions{})
}

func (k *KubernetesClient) GetService(
	ctx context.Context,
	namespace string,
	name string,
) (*corev1.Service, error) {
	return k.clientset.CoreV1().
		Services(namespace).
		Get(ctx, name, metav1.GetOptions{})
}

func (k *KubernetesClient) UpdateService(
	ctx context.Context,
	namespace string,
	service *corev1.Service,
) (*corev1.Service, error) {
	if service == nil {
		return nil, errors.New("service cannot be nil")
	}

	return k.clientset.CoreV1().
		Services(namespace).
		Update(ctx, service, metav1.UpdateOptions{})
}

func (k *KubernetesClient) DeleteService(
	ctx context.Context,
	namespace string,
	name string,
) error {
	return k.clientset.CoreV1().
		Services(namespace).
		Delete(ctx, name, metav1.DeleteOptions{})
}

func (k *KubernetesClient) ExecTerminal(
	ctx context.Context,
	namespace string,
	podName string,
	containerName string,
	stdin io.Reader,
	stdout io.Writer,
) error {

	req := k.clientset.CoreV1().
		RESTClient().
		Post().
		Resource("pods").
		Name(podName).
		Namespace(namespace).
		SubResource("exec").
		VersionedParams(
			&corev1.PodExecOptions{
				Container: containerName,
				Command:   []string{"/bin/sh"},
				Stdin:     true,
				Stdout:    true,
				Stderr:    true,
				TTY:       true,
			},
			scheme.ParameterCodec,
		)

	executor, err := remotecommand.NewSPDYExecutor(
		k.config,
		"POST",
		req.URL(),
	)
	if err != nil {
		return err
	}

	return executor.StreamWithContext(
		ctx,
		remotecommand.StreamOptions{
			Stdin:  stdin,
			Stdout: stdout,
			Tty:    true,
		},
	)

}
