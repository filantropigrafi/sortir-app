const database = new Map<string, Record<string, any>>();
let autoId = 0;
const clone = <T>(value: T): T => structuredClone(value);
export const adapter = {
  reset() {
    database.clear();
    autoId = 0;
  },
  seed(path: string, value: Record<string, any>) {
    database.set(path, clone(value));
  },
  read(path: string) {
    return clone(database.get(path));
  },
};
export const initializeApp = () => ({}),
  initializeFirestore = () => ({}),
  persistentLocalCache = () => ({}),
  persistentMultipleTabManager = () => ({});
export const getAuth = () => ({}),
  setPersistence = async () => {},
  browserLocalPersistence = {},
  signOut = async () => {},
  signInWithEmailAndPassword = async () => ({});
export const collection = (...args: any[]) => ({
  path: args.filter((item) => typeof item === "string").join("/"),
});
export const doc = (...args: any[]) => {
  const pathSegments = args.filter((item) => typeof item === "string");
  const parent = args.find(
    (item) => item && typeof item.path === "string",
  ) as { path: string } | undefined;
  const path =
    parent && pathSegments.length === 0
      ? `${parent.path}/generated-${++autoId}`
      : [parent?.path, ...pathSegments].filter(Boolean).join("/");
  return { path, id: path.split("/").pop() };
};
export const orderBy = () => ({}),
  where = () => ({}),
  query = (ref: any) => ref,
  onSnapshot = () => () => {};
export const arrayUnion = (...items: any[]) => ({ __union: items });
function snapshot(ref: { path: string }) {
  return {
    exists: () => database.has(ref.path),
    data: () => clone(database.get(ref.path)),
  };
}
export const getDoc = async (ref: { path: string }) => snapshot(ref);
export const getDocs = async () => ({ docs: [] });
function update(ref: { path: string }, value: Record<string, any>) {
  const old = database.get(ref.path) || {},
    next = clone(value);
  for (const [key, item] of Object.entries(next))
    if (item?.__union) next[key] = [...(old[key] || []), ...item.__union];
  database.set(ref.path, { ...old, ...next });
}
export const updateDoc = async (
  ref: { path: string },
  value: Record<string, any>,
) => update(ref, value);
export const setDoc = async (
  ref: { path: string },
  value: Record<string, any>,
) => {
  database.set(ref.path, clone(value));
};
export const deleteDoc = async (ref: { path: string }) => {
  database.delete(ref.path);
};
export const runTransaction = async (
  _db: any,
  callback: (transaction: any) => Promise<any>,
) => {
  const writes: (() => void)[] = [];
  const result = await callback({
    get: async (ref: { path: string }) => snapshot(ref),
    update: (ref: { path: string }, value: Record<string, any>) =>
      writes.push(() => update(ref, value)),
    set: (ref: { path: string }, value: Record<string, any>) =>
      writes.push(() => database.set(ref.path, clone(value))),
  });
  writes.forEach((write) => write());
  return result;
};
export const writeBatch = () => {
  const writes: (() => void)[] = [];
  return {
    set(ref: { path: string }, value: Record<string, any>) {
      writes.push(() => database.set(ref.path, clone(value)));
    },
    delete(ref: { path: string }) {
      writes.push(() => database.delete(ref.path));
    },
    async commit() {
      writes.forEach((write) => write());
    },
  };
};
