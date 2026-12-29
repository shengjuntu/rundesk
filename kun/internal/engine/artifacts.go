package kun

import (
	"github.com/your-org/kun/sdk/evaluation"
	p "github.com/your-org/kun/sdk/protocol"
)

const maxArtifactBytes = evaluation.MaxArtifactBytes

func captureArtifacts(workspace string, rules []p.ArtifactRule) *p.ArtifactEvidence {
	return evaluation.CaptureArtifacts(workspace, rules)
}
