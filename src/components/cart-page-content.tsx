'use client';

import { useState } from 'react';
import { formatMoney } from '../lib/format';
import Link from 'next/link';
import { CartLines } from './cart-drawer';
import { useCart } from './cart-provider';

export function CartPageContent() {
  const { subtotal, count } = useCart();
  const [message, setMessage] = useState('');
  return (
    <main className="sq-cart-page" id="MainContent">
      <div className="sq-cart-page__heading">
        <h1>Your cart</h1>
        <Link href="/collections/all">Continue shopping</Link>
      </div>
      <CartLines />
      {count > 0 && (
        <div className="sq-cart-page__summary">
          <div><span>Subtotal ({count} items)</span><strong>{formatMoney(subtotal)}</strong></div>
          <p>Taxes and shipping calculated at checkout.</p>
          <button type="button" onClick={() => setMessage('Checkout is intentionally disabled in this front-end demo. No order or payment was created.')}>Demo checkout</button>
          {message && <p role="status" className="sq-local-cart__notice">{message}</p>}
        </div>
      )}
    </main>
  );
}
