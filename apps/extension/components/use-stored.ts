import { useEffect, useState } from 'react';
import type { WxtStorageItem } from 'wxt/utils/storage';

/** A storage item's value, kept current; undefined while it loads. */
export function useStored<T>(item: WxtStorageItem<T, Record<string, unknown>>): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void item.getValue().then((current) => {
      if (active) setValue(current);
    });
    const unwatch = item.watch((next) => {
      setValue(next);
    });
    return () => {
      active = false;
      unwatch();
    };
  }, [item]);
  return value;
}
