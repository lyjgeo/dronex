'use client';

import { useEffect, useState } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { formatMoney } from '../lib/format';
import { useCart, type CartLine } from './cart-provider';

function QuantityControl({ line }: { line: CartLine }) {
  const { updateQuantity } = useCart();
  return (
    <div className="sq-local-cart__quantity" aria-label={`Quantity for ${line.title}`}>
      <button type="button" onClick={() => updateQuantity(line.key, line.quantity - 1)} aria-label="Decrease quantity">
        <Minus size={14} />
      </button>
      <span>{line.quantity}</span>
      <button type="button" onClick={() => updateQuantity(line.key, line.quantity + 1)} aria-label="Increase quantity">
        <Plus size={14} />
      </button>
    </div>
  );
}

export function CartLines() {
  const { lines, removeLine } = useCart();
  if (!lines.length) {
    return (
      <div className="sq-local-cart__empty">
        <ShoppingBag size={36} strokeWidth={1.4} />
        <h2>Your cart is empty</h2>
        <p>Explore drones, payloads, batteries and accessories.</p>
        <Link href="/collections/all">Shop all products</Link>
      </div>
    );
  }
  return (
    <div className="sq-local-cart__lines">
      {lines.map((line) => (
        <article className="sq-local-cart__line" key={line.key}>
          <a href={`/products/${line.handle}`} className="sq-local-cart__image">
            {line.image ? <img src={line.image} alt={line.title} /> : <ShoppingBag size={26} />}
          </a>
          <div className="sq-local-cart__details">
            <a href={`/products/${line.handle}`}>{line.title}</a>
            {line.variantTitle !== 'Default Title' && <p>{line.variantTitle}</p>}
            <strong>{formatMoney(line.price)}</strong>
            <QuantityControl line={line} />
          </div>
          <button className="sq-local-cart__remove" type="button" onClick={() => removeLine(line.key)} aria-label={`Remove ${line.title}`}>
            <Trash2 size={16} />
          </button>
        </article>
      ))}
    </div>
  );
}

export function CartDrawer() {
  const { isOpen, closeCart, count, subtotal } = useCart();
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCart();
    };
    document.body.classList.add('sq-cart-open');
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.classList.remove('sq-cart-open');
      window.removeEventListener('keydown', handleKey);
    };
  }, [closeCart, isOpen]);

  return (
    <div className={`sq-local-cart ${isOpen ? 'is-open' : ''}`} aria-hidden={!isOpen}>
      <button className="sq-local-cart__overlay" type="button" onClick={closeCart} aria-label="Close cart" tabIndex={isOpen ? 0 : -1} />
      <aside className="sq-local-cart__drawer" role="dialog" aria-modal="true" aria-label="Shopping cart">
        <div className="sq-local-cart__header">
          <h2>Your cart <span>({count})</span></h2>
          <button type="button" onClick={closeCart} aria-label="Close cart"><X size={22} /></button>
        </div>
        <div className="sq-local-cart__body"><CartLines /></div>
        <div className="sq-local-cart__footer">
          <div className="sq-local-cart__subtotal"><span>Subtotal</span><strong>{formatMoney(subtotal)}</strong></div>
          <p>Taxes and shipping calculated at checkout.</p>
          <button type="button" className="sq-local-cart__checkout" onClick={() => setMessage('Checkout is intentionally disabled in this front-end demo. No order or payment was created.')}>Demo checkout</button>
          {message && <div className="sq-local-cart__notice" role="status">{message}</div>}
          <Link href="/cart" onClick={closeCart}>View full cart</Link>
        </div>
      </aside>
    </div>
  );
}
