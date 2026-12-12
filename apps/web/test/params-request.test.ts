import { describe, expect, it } from 'vitest';
import { changedParams, paramsRequest } from '../src/lib/params-request';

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

describe('paramètres de l’adresse changés', () => {
  it('sets and removes the parameters changed, keeping or dropping the others, the address read left as it is', () => {
    const current = new URLSearchParams('a=1&b=2');
    expect(changedParams(current, { a: '3', b: null, c: '' }).toString()).toBe('a=3');
    expect(changedParams(current, { c: '4' }, true).toString()).toBe('c=4');
    expect(changedParams(current, { d: undefined }).toString()).toBe('a=1&b=2');
    expect(current.toString()).toBe('a=1&b=2');
  });
});
