import { describe, expect, it, vi } from 'vitest';
import { createTLStore, defaultShapeUtils, defaultBindingUtils, PageRecordType } from 'tldraw';
import { AgentActionManager } from '@/lib/tldraw-agent/client/agent/managers/AgentActionManager';
import { UpdateActionUtil } from '@/lib/tldraw-agent/client/actions/UpdateActionUtil';

// A model action that throws half-way must leave the board exactly as it was (and be re-thrown for the caller to skip),
// instead of escaping editor.run, which makes tldraw treat the store as corrupted and crash the whole whiteboard.
describe('agent actions with malformed model output', () => {
  const store = () => {
    const s = createTLStore({ shapeUtils: defaultShapeUtils, bindingUtils: defaultBindingUtils });
    return s;
  };

  it('rolls back a half-applied action and re-throws', () => {
    const s = store();
    const before = s.allRecords().length;
    const util = {
      applyAction: () => {
        s.put([PageRecordType.create({ id: PageRecordType.createId('half'), name: 'half-drawn', index: 'a9' as never })]);
        throw new TypeError("Cannot read properties of undefined (reading 'shapeId')");
      },
      savesToHistory: () => true,
    };
    const agent = { editor: { store: s }, setIsActingOnEditor: vi.fn(), onError: vi.fn() };
    const manager = Object.assign(Object.create(AgentActionManager.prototype), { agent, getAgentActionUtil: () => util });
    expect(() => manager.act({ _type: 'update', complete: true, time: 0 } as never, {} as never)).toThrow(/shapeId/);
    expect(s.allRecords().length).toBe(before); // what the action wrote before failing is gone
    expect(agent.onError).not.toHaveBeenCalled(); // a skipped model glitch is not an error toast
    expect(agent.setIsActingOnEditor).toHaveBeenLastCalledWith(false);
  });

  it('drops an update action that has no update object', () => {
    const util = Object.create(UpdateActionUtil.prototype);
    expect(util.sanitizeAction({ _type: 'update', intent: 'x', complete: true, time: 0 } as never, {} as never)).toBeNull();
  });
});
