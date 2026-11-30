package workspace

import (
	"strings"
	"testing"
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
