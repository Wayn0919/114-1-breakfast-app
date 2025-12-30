// src/contexts/CartProvider.jsx
import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useUser } from '@clerk/clerk-react';
import CartContext from './cartContext';
import * as api from '../services/api';

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const { user, isLoaded: isUserLoaded } = useUser();
  const userId = user?.id;

  // 輔助：重新抓購物車
  const refreshCart = useCallback(async () => {
    if (!userId) return;
    try {
      const items = await api.fetchCart(userId);
      setCartItems(items);
    } catch (err) {
      console.error("刷新購物車失敗:", err);
      setError(err?.message || String(err));
    }
  }, [userId]);

  // 初次載入/登入登出切換：載入購物車
  useEffect(() => {
    if (!isUserLoaded) return;

    if (!userId) {
      setCartItems([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    const loadCart = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const items = await api.fetchCart(userId);
        setCartItems(items);
      } catch (err) {
        setError(err?.message || String(err));
      } finally {
        setIsLoading(false);
      }
    };

    loadCart();
  }, [userId, isUserLoaded]);

  // 加入購物車
  const addToCart = useCallback(async (menuItem) => {
    if (!userId) throw new Error("請先登入");

    try {
      setError(null);

      const existingItem = await api.findCartItemByMenuId(menuItem.id, userId);

      if (existingItem) {
        await api.updateCartItem(existingItem.id, { quantity: (existingItem.quantity || 0) + 1 });
      } else {
        await api.addCartItem({
          ...menuItem,
          menuItemId: menuItem.id,
          userId,
          quantity: 1,
        });
      }

      await refreshCart();
    } catch (err) {
      setError(err?.message || String(err));
      throw err;
    }
  }, [userId, refreshCart]);

  // 移除商品
  const removeFromCart = useCallback(async (itemId) => {
    if (!userId) throw new Error("請先登入");

    try {
      setError(null);
      await api.removeCartItem(itemId);
      await refreshCart();
    } catch (err) {
      setError(err?.message || String(err));
      throw err;
    }
  }, [userId, refreshCart]);

  // 更新數量（0 = 刪除）
  const updateQuantity = useCallback(async (itemId, newQuantity) => {
    if (!userId) throw new Error("請先登入");

    const quantity = Math.max(0, Number(newQuantity) || 0);

    try {
      setError(null);

      if (quantity === 0) {
        await removeFromCart(itemId);
        return;
      }

      await api.updateCartItem(itemId, { quantity });
      await refreshCart();
    } catch (err) {
      setError(err?.message || String(err));
      throw err;
    }
  }, [userId, refreshCart, removeFromCart]);

  // 清空購物車（用 Promise.all 速度更快）
  const clearCart = useCallback(async () => {
    if (!userId) return;

    try {
      setError(null);
      const userCartItems = await api.fetchCart(userId);
      await Promise.all(userCartItems.map(item => api.removeCartItem(item.id)));
      await refreshCart();
    } catch (err) {
      console.error("清空購物車失敗:", err);
      setError(err?.message || String(err));
      throw err;
    }
  }, [userId, refreshCart]);

  // 計算
  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + (item.quantity || 0), 0),
    [cartItems]
  );

  const totalAmount = useMemo(
    () => cartItems.reduce((sum, item) => sum + (item.price || 0) * (item.quantity || 0), 0),
    [cartItems]
  );

  // 結帳
  const checkout = useCallback(async () => {
    if (!userId) throw new Error("使用者未登入");
    if (cartItems.length === 0) throw new Error("購物車是空的");

    const orderPayload = {
      userId,
      items: cartItems.map(item => ({
        menuItemId: item.menuItemId ?? item.id, // 保底避免 undefined
        name: item.name,
        price: item.price,
        quantity: item.quantity,
      })),
      totalAmount,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    try {
      setError(null);
      await api.createOrder(orderPayload);
      await clearCart();
      return orderPayload;
    } catch (err) {
      console.error("結帳失敗:", err);
      setError(err?.message || String(err));
      throw err;
    }
  }, [userId, cartItems, totalAmount, clearCart]);

  const value = useMemo(() => ({
    cartItems,
    cartCount,
    totalAmount,
    isLoading,
    error,
    addToCart,
    removeFromCart,
    updateQuantity,
    checkout,
    clearCart,
  }), [
    cartItems,
    cartCount,
    totalAmount,
    isLoading,
    error,
    addToCart,
    removeFromCart,
    updateQuantity,
    checkout,
    clearCart
  ]);

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
}
