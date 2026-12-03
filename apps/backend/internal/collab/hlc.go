package collab

import (
	"fmt"
	"sync"
	"time"
)

// Clock generates monotonic deterministic Hybrid Logical Clock timestamps (<13-digit ms>-<4-digit counter>-<node>)
// for tie-breaking concurrent field/register updates across learners and teachers (ADR 0008).
type Clock struct {
	mu      sync.Mutex
	nodeID  string
	lastMS  int64
	counter int
}

func NewClock(nodeID string) *Clock {
	if nodeID == "" {
		nodeID = "srv"
	}
	return &Clock{nodeID: nodeID}
}

func (c *Clock) Next() string {
	c.mu.Lock()
	defer c.mu.Unlock()

	nowMS := time.Now().UTC().UnixMilli()
	if nowMS > c.lastMS {
		c.lastMS = nowMS
		c.counter = 0
	} else {
		c.counter++
	}
	return fmt.Sprintf("%013d-%04d-%s", c.lastMS, c.counter, c.nodeID)
}
