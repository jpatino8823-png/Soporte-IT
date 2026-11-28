/** Reemplazo mínimo de aws-amplify/utils (Hub e I18n). */
type Payload = { event: string; data?: unknown };
type Cb = (m: { payload: Payload }) => void;
const channels = new Map<string, Set<Cb>>();

export const Hub = {
  listen(channel: string, cb: Cb) {
    if (!channels.has(channel)) channels.set(channel, new Set());
    channels.get(channel)!.add(cb);
    return () => channels.get(channel)?.delete(cb);
  },
  dispatch(channel: string, payload: Payload) {
    channels.get(channel)?.forEach((cb) => {
      try {
        cb({ payload });
      } catch (e) {
        console.warn(e);
      }
    });
  },
};

export const I18n = {
  putVocabularies(_v: unknown) {},
  setLanguage(_l: string) {},
};
