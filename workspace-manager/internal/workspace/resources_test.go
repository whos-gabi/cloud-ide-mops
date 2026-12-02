package workspace

import (
	"strings"
	"testing"

	corev1 "k8s.io/api/core/v1"
)

func TestBuildDeploymentPreparesWorkspaceVolumeForRuntime(t *testing.T) {
	deployment := BuildDeployment(CreateWorkspaceRequest{
		WorkspaceID: "ws-test",
		UserID:      "user-test",
	})
	podSpec := deployment.Spec.Template.Spec

	if len(podSpec.InitContainers) != 1 {
		t.Fatalf("expected one volume-permission init container, got %d", len(podSpec.InitContainers))
	}

	init := podSpec.InitContainers[0]
	if init.SecurityContext == nil || init.SecurityContext.RunAsUser == nil || *init.SecurityContext.RunAsUser != 0 {
		t.Fatal("expected the volume-permission init container to run as root")
	}
	if len(init.VolumeMounts) != 1 || init.VolumeMounts[0].Name != "workspace" {
		t.Fatal("expected the init container to mount the workspace volume")
	}
	command := strings.Join(init.Command, " ")
	if !strings.Contains(command, "chown 1000:1000 /workspace") ||
		!strings.Contains(command, "chmod 0770 /workspace") {
		t.Fatalf("expected the init container to grant workspace UID/GID write access, got %q", command)
	}

	for _, container := range podSpec.Containers {
		if container.SecurityContext == nil ||
			container.SecurityContext.RunAsUser == nil ||
			*container.SecurityContext.RunAsUser != workspaceUID {
			t.Fatalf("expected container %q to run as workspace UID %d", container.Name, workspaceUID)
		}

		if container.Name == "workspace-runtime" {
			env := make(map[string]string, len(container.Env))
			for _, variable := range container.Env {
				env[variable.Name] = variable.Value
			}
			if env["HOME"] != "/workspace" {
				t.Fatalf("expected runtime HOME to be /workspace, got %q", env["HOME"])
			}
			if env["GOCACHE"] != "/workspace/.cache/go-build" {
				t.Fatalf("expected Go build cache in workspace, got %q", env["GOCACHE"])
			}
		}
	}
}

func TestBuildDeploymentLimitsTheRuntime(t *testing.T) {
	deployment := BuildDeployment(CreateWorkspaceRequest{WorkspaceID: "ws-test", UserID: "user-test"})

	for _, container := range deployment.Spec.Template.Spec.Containers {
		if container.Name != "workspace-runtime" {
			continue
		}
		limits := container.Resources.Limits
		for name, want := range map[string]string{"cpu": "1", "memory": "1Gi", "ephemeral-storage": "2Gi"} {
			got, ok := limits[corev1.ResourceName(name)]
			if !ok || got.String() != want {
				t.Fatalf("expected a %s limit of %s, got %q", name, want, got.String())
			}
		}
		// Without requests, Kubernetes would request the whole limit.
		if container.Resources.Requests.Memory().Cmp(*limits.Memory()) >= 0 {
			t.Fatal("expected the memory request to stay below the limit")
		}
		return
	}
	t.Fatal("workspace-runtime container not found")
}
