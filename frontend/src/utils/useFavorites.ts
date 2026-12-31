import { useEffect, useState } from "react";

const FAVORITES_KEY = "tw_etf_favorites";

function loadFavorites(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
    if (Array.isArray(saved)) return new Set(saved.filter(value => typeof value === "string"));
  } catch {
    // Browsers can disable storage.
  }
  return new Set();
}

export function useFavorites() {
  const [favorites, setFavorites] = useState(loadFavorites);
  const [storageError, setStorageError] = useState(false);

  const toggleFavorite = (ticker: string) => {
    const next = new Set(favorites);
    if (next.has(ticker)) next.delete(ticker);
    else next.add(ticker);
    setFavorites(next);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  };

  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === FAVORITES_KEY || !e.key) setFavorites(loadFavorites());
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  return { favorites, storageError, toggleFavorite };
}
