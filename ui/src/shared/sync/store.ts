import { useSyncExternalStore } from 'react';
import type { Parameter, Snapshot } from '../api/types';
import { derive, emptyParameters, emptyRows, emptyThingParameters, type Derived, type ParamKeys } from './selectors';
import type { PendingThing, Row } from './types';

type Stored = {
  /** null — связь ещё не проверяли (старт приложения) */
  online: boolean | null;
  /** локальная копия прочитана из IndexedDB */
  ready: boolean;
  snapshot: Snapshot | null;
  pending: PendingThing[];
  syncing: boolean;
  /** счётчик успешных изменений на сервере: по нему локальная копия узнаёт, что устарела */
  mutationSeq: number;
  /** localId → id на сервере у вещей, отправленных последними */
  syncedIds: Record<number, number>;
};

export type State = Stored & Derived;

let state: State = {
  online: null,
  ready: false,
  snapshot: null,
  pending: [],
  syncing: false,
  mutationSeq: 0,
  syncedIds: {},
  rows: emptyRows,
  paramKeys: new Map(),
};

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Сменить сохраняемую часть состояния; строки списка пересчитываются сами */
export const update = (patch: Partial<Stored>) => {
  const next: State = { ...state, ...patch };
  if (patch.snapshot !== undefined || patch.pending !== undefined) {
    Object.assign(next, derive(next.snapshot, next.pending));
  }
  state = next;
  for (const listener of listeners) listener();
};

export const getState = () => state;
export const subscribeState = subscribe;

export const markOnline = () => {
  if (state.online !== true) update({ online: true });
};

export const markOffline = () => {
  if (state.online !== false) update({ online: false });
};

export const setSyncing = (syncing: boolean) => {
  if (state.syncing !== syncing) update({ syncing });
};

export const noteMutation = () => update({ mutationSeq: state.mutationSeq + 1 });

const GETTERS = {
  online: () => state.online,
  ready: () => state.ready,
  snapshot: () => state.snapshot,
  pending: () => state.pending,
  syncing: () => state.syncing,
  mutationSeq: () => state.mutationSeq,
  syncedIds: () => state.syncedIds,
  rows: () => state.rows,
  paramKeys: () => state.paramKeys,
} satisfies Record<keyof State, () => unknown>;

const useField = <K extends keyof State>(key: K): State[K] =>
  useSyncExternalStore(subscribe, GETTERS[key] as () => State[K]);

export const useOnline = () => useField('online');
export const useReady = () => useField('ready');
export const useRows = (): Row[] => useField('rows');
export const usePending = (): PendingThing[] => useField('pending');
export const useSyncing = () => useField('syncing');
export const useSyncedIds = () => useField('syncedIds');
export const useParamKeys = (): ParamKeys => useField('paramKeys');
/** null — локальной копии ещё нет (первый запуск на устройстве) */
export const useSnapshot = (): Snapshot | null => useField('snapshot');

export const useParameters = (): Parameter[] => {
  const snapshot = useField('snapshot');
  return snapshot?.parameters ?? emptyParameters;
};

/** привязки параметров к вещам — для фильтра в списке */
export const useThingParameterRefs = (): Snapshot['thingParameters'] => {
  const snapshot = useField('snapshot');
  return snapshot?.thingParameters ?? emptyThingParameters;
};
