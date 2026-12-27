'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface CartLine {
  key: string;
  productId: number;
  variantId: number;
  handle: string;
  title: string;
  variantTitle: string;
  image: string | null;
  price: number;
  quantity: number;
}

export type NewCartLine = Omit<CartLine, 'key' | 'quantity'> & { quantity?: number };

interface CartContextValue {
  lines: CartLine[];
  count: number;
  subtotal: number;
  isOpen: boolean;
  addLine: (line: NewCartLine) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeLine: (key: string) => void;
  openCart: () => void;
  closeCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);
const STORAGE_KEY = 'skyquest-demo-cart-v1';

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== 'object') return false;
  const line = value as Partial<CartLine>;
  return typeof line.key === 'string'
    && typeof line.productId === 'number'
    && typeof line.variantId === 'number'
    && typeof line.handle === 'string'
    && typeof line.title === 'string'
    && typeof line.price === 'number'
    && typeof line.quantity === 'number';
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const linesRef = useRef<CartLine[]>([]);

  const commit = useCallback((next: CartLine[]) => {
    linesRef.current = next;
    setLines(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The in-memory cart still works when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          const restored = parsed.filter(isCartLine);
          linesRef.current = restored;
          setLines(restored);
        }
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);
  const addLine = useCallback((line: NewCartLine) => {
    const key = `${line.productId}:${line.variantId}`;
    const current = linesRef.current;
    const existing = current.find((candidate) => candidate.key === key);
    const next = existing
      ? current.map((candidate) => candidate.key === key
        ? { ...candidate, quantity: candidate.quantity + (line.quantity || 1) }
        : candidate)
      : [...current, { ...line, key, quantity: line.quantity || 1 }];
    commit(next);
    setIsOpen(true);
  }, [commit]);
  const updateQuantity = useCallback((key: string, quantity: number) => {
    const current = linesRef.current;
    commit(quantity <= 0
      ? current.filter((line) => line.key !== key)
      : current.map((line) => line.key === key ? { ...line, quantity } : line));
  }, [commit]);
  const removeLine = useCallback((key: string) => {
    commit(linesRef.current.filter((line) => line.key !== key));
  }, [commit]);

  useEffect(() => {
    const handleOpen = () => openCart();
    const handleAdd = (event: Event) => {
      const detail = (event as CustomEvent<NewCartLine>).detail;
      if (detail) addLine(detail);
    };
    window.addEventListener('sq:cart-open', handleOpen);
    window.addEventListener('sq:cart-add', handleAdd);
    return () => {
      window.removeEventListener('sq:cart-open', handleOpen);
      window.removeEventListener('sq:cart-add', handleAdd);
    };
  }, [addLine, openCart]);

  const count = lines.reduce((total, line) => total + line.quantity, 0);
  useEffect(() => {
    document.querySelectorAll<HTMLElement>('.cart-bubble__text-count').forEach((element) => {
      element.textContent = String(count);
    });
    document.querySelectorAll<HTMLElement>('.cart-bubble').forEach((element) => {
      element.hidden = count === 0;
    });
    document.querySelectorAll('cart-icon').forEach((element) => element.setAttribute('data-cart-count', String(count)));
  }, [count]);

  const value = useMemo<CartContextValue>(() => ({
    lines,
    count,
    subtotal: lines.reduce((total, line) => total + line.price * line.quantity, 0),
    isOpen,
    addLine,
    updateQuantity,
    removeLine,
    openCart,
    closeCart,
  }), [addLine, closeCart, count, isOpen, lines, openCart, removeLine, updateQuantity]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}
