import { describe, expect, it } from 'vitest';
import { paramsRequest } from '../src/lib/params-request';

const KEYS = ['edit', 'new', 'task'] as const;

describe('request made by parameters of the address (`paramsRequest`)', () => {
  it('none without any of its parameters (the others left aside)', () => {
    expect(paramsRequest(new URLSearchParams('tab=countdowns'), KEYS)).toBeNull();
  });

  it('its values, the missing ones null, and the same key for the same request', () => {
    const request = paramsRequest(new URLSearchParams('new=1&task=t1&tab=alarms'), KEYS)!;
    expect(request.values).toEqual({ edit: null, new: '1', task: 't1' });
    expect(paramsRequest(new URLSearchParams('task=t1&new=1'), KEYS)!.key).toBe(request.key);
    expect(paramsRequest(new URLSearchParams('new=1&task=t2'), KEYS)!.key).not.toBe(request.key);
    expect(paramsRequest(new URLSearchParams('edit=a1'), KEYS)!.values).toEqual({ edit: 'a1', new: null, task: null });
  });
});
