import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createInitialState,
  DELIVERY_FEE,
  seedReviews,
  tableZone,
} from "./data";
import type {
  AppState,
  CustomerDetails,
  Order,
  OrderStatus,
  PaymentMethod,
  Product,
  Review,
  Role,
  ServiceType,
  StaffMember,
  TableOrderInput,
  Theme,
} from "./types";
import { cartCount } from "./lib";

const STORAGE_KEY = "domitacos-demo-v2";

interface AppContextValue {
  state: AppState;
  productById: (id: string) => Product | undefined;
  activeOrder: Order | undefined;
  cartItems: number;
  setRole: (role: Role) => void;
  setTheme: (theme: Theme) => void;
  trackOrder: (orderId: string) => void;
  setServiceMode: (serviceType: ServiceType) => void;
  addToCart: (productId: string, quantity?: number, notes?: string) => void;
  setCartQuantity: (productId: string, quantity: number, notes?: string) => void;
  removeCartLine: (productId: string, notes?: string) => void;
  clearCart: () => void;
  placeOrder: (
    customer: CustomerDetails,
    payment: PaymentMethod,
    tip?: number,
  ) => Order | null;
  placeTableOrder: (input: TableOrderInput) => Order | null;
  releaseTable: (tableNumber: number) => boolean;
  payTable: (tableNumber: number, method: PaymentMethod) => number;
  payOrder: (orderId: string, method: PaymentMethod) => number;
  confirmOrderWhatsApp: (orderId: string) => void;
  reopenTable: (tableNumber: number) => boolean;
  updateOrderStatus: (orderId: string, status: OrderStatus, courier?: string) => void;
  saveProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  toggleProductAvailability: (id: string) => void;
  addStaffMember: (member: StaffMember) => void;
  toggleStaffStatus: (id: string) => void;
  addReview: (review: Omit<Review, "id" | "createdAt">) => void;
  resetDemo: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadState(): AppState {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as AppState;
      if (
        parsed &&
        Array.isArray(parsed.products) &&
        Array.isArray(parsed.orders) &&
        Array.isArray(parsed.staff) &&
        parsed.customer?.serviceType
      ) {
        return {
          ...parsed,
          theme: parsed.theme === "dark" ? "dark" : "light",
          reviews: Array.isArray(parsed.reviews) ? parsed.reviews : seedReviews,
          // La cocina ahora trabaja con dos estados: pendiente y listo.
          // Las comandas antiguas que quedaron "en preparación" vuelven a pendientes.
          // El domicilio tiene una tarifa fija de $6.000.
          orders: parsed.orders.map((order) => {
            const status =
              order.status === "preparing" ? ("pending" as const) : order.status;
            const deliveryFee =
              order.serviceType === "dine_in" ? 0 : DELIVERY_FEE;
            const tip = Math.max(0, order.tip ?? 0);
            return {
              ...order,
              status,
              deliveryFee,
              total: order.subtotal + deliveryFee + tip,
            };
          }),
        };
      }
    }
  } catch {
    // A fresh demo state is safer than a broken local copy.
  }
  return createInitialState();
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Persistence is a convenience; the prototype still works without it.
    }
  }, [state]);

  const setRole = useCallback((role: Role) => {
    setState((prev) => ({ ...prev, role }));
  }, []);

  const setTheme = useCallback((theme: Theme) => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const trackOrder = useCallback((orderId: string) => {
    setState((prev) => ({ ...prev, activeOrderId: orderId, role: "client" }));
  }, []);

  const setServiceMode = useCallback((serviceType: ServiceType) => {
    setState((prev) => ({
      ...prev,
      customer: { ...prev.customer, serviceType },
    }));
  }, []);

  const addToCart = useCallback((productId: string, quantity = 1, notes = "") => {
    setState((prev) => {
      const product = prev.products.find((item) => item.id === productId);
      if (!product || !product.available) return prev;
      const existing = prev.cart.find(
        (line) => line.productId === productId && line.notes === notes,
      );
      const cart = existing
        ? prev.cart.map((line) =>
            line === existing ? { ...line, quantity: line.quantity + quantity } : line,
          )
        : [...prev.cart, { productId, quantity, notes }];
      return { ...prev, cart };
    });
  }, []);

  const setCartQuantity = useCallback(
    (productId: string, quantity: number, notes = "") => {
      setState((prev) => {
        if (quantity <= 0) {
          return {
            ...prev,
            cart: prev.cart.filter(
              (line) => !(line.productId === productId && line.notes === notes),
            ),
          };
        }
        const exists = prev.cart.some(
          (line) => line.productId === productId && line.notes === notes,
        );
        return {
          ...prev,
          cart: exists
            ? prev.cart.map((line) =>
                line.productId === productId && line.notes === notes
                  ? { ...line, quantity }
                  : line,
              )
            : [...prev.cart, { productId, quantity, notes }],
        };
      });
    },
    [],
  );

  const removeCartLine = useCallback((productId: string, notes = "") => {
    setState((prev) => ({
      ...prev,
      cart: prev.cart.filter(
        (line) => !(line.productId === productId && line.notes === notes),
      ),
    }));
  }, []);

  const clearCart = useCallback(() => {
    setState((prev) => ({ ...prev, cart: [] }));
  }, []);

  const placeOrder = useCallback(
    (customer: CustomerDetails, payment: PaymentMethod, tip = 0): Order | null => {
      if (!state.cart.length) return null;
      const items = state.cart
        .map((line) => {
          const product = state.products.find((item) => item.id === line.productId);
          if (!product) return null;
          return {
            productId: product.id,
            name: product.name,
            price: product.price,
            quantity: line.quantity,
            notes: line.notes,
            image: product.image,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (!items.length) return null;

      const subtotal = items.reduce((sum, line) => sum + line.price * line.quantity, 0);
      const dineIn = customer.serviceType === "dine_in";
      const deliveryFee = dineIn ? 0 : DELIVERY_FEE;
      const tipAmount = Math.max(0, Math.round(tip));
      const maxCode = state.orders.reduce((max, order) => {
        const numeric = Number(order.code.replace(/\D/g, ""));
        return Number.isFinite(numeric) ? Math.max(max, numeric) : max;
      }, 1048);
      const code = `DT-${maxCode + 1}`;
      const now = Date.now();
      const tableNumber = dineIn ? (customer.tableNumber ?? 7) : undefined;
      const zone =
        dineIn ? (customer.tableZone ?? tableZone(tableNumber)) : undefined;
      const order: Order = {
        id: `ord-${maxCode + 1}`,
        code,
        createdAt: now,
        updatedAt: now,
        status: "pending",
        serviceType: customer.serviceType,
        tableNumber,
        tableZone: zone,
        customerName: customer.name,
        phone: customer.phone,
        address: dineIn ? `Mesa ${tableNumber} · ${zone}` : customer.address,
        addressNotes: dineIn
          ? "Servicio en mesa · Local físico"
          : customer.addressNotes,
        paymentMethod: payment,
        paymentNotes: customer.paymentNotes?.trim() ?? "",
        items,
        subtotal,
        deliveryFee,
        total: subtotal + deliveryFee + tipAmount,
        tip: tipAmount,
        etaMinutes: dineIn ? 22 : 38,
      };

      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
        cart: [],
        customer,
        activeOrderId: order.id,
      }));
      return order;
    },
    [state.cart, state.orders, state.products],
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus, courier?: string) => {
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.id === orderId
            ? {
                ...order,
                status,
                updatedAt: Date.now(),
                courier: courier ?? order.courier,
              }
            : order,
        ),
      }));
    },
    [],
  );

  /**
   * Registra que el pedido fue validado por WhatsApp. En producción este
   * estado debería confirmarlo el webhook de WhatsApp Cloud API; aquí deja
   * la trazabilidad para que administración pueda revisar el pedido.
   */
  const confirmOrderWhatsApp = useCallback((orderId: string) => {
    setState((prev) => ({
      ...prev,
      orders: prev.orders.map((order) =>
        order.id === orderId
          ? {
              ...order,
              whatsappConfirmedAt: Date.now(),
              updatedAt: Date.now(),
            }
          : order,
      ),
    }));
  }, []);

  /**
   * Crea una comanda de mesa desde el rol mesero. Cada ronda se envía como
   * una comanda independiente para que cocina y mesero sigan el mismo código.
   */
  const placeTableOrder = useCallback(
    (input: TableOrderInput): Order | null => {
      const items = input.items
        .filter((line) => line.quantity > 0)
        .map((line) => {
          const product = state.products.find((item) => item.id === line.productId);
          if (!product || !product.available) return null;
          return {
            productId: product.id,
            name: product.name,
            price: product.price,
            quantity: Math.round(line.quantity),
            notes: line.notes?.trim() ?? "",
            image: product.image,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (!items.length) return null;

      const subtotal = items.reduce((sum, line) => sum + line.price * line.quantity, 0);
      const maxCode = state.orders.reduce((max, order) => {
        const numeric = Number(order.code.replace(/\D/g, ""));
        return Number.isFinite(numeric) ? Math.max(max, numeric) : max;
      }, 1048);
      const code = `DT-${maxCode + 1}`;
      const now = Date.now();
      const zone = tableZone(input.tableNumber);
      const customerName = input.customerName.trim() || `Mesa ${input.tableNumber}`;
      const order: Order = {
        id: `ord-${maxCode + 1}`,
        code,
        createdAt: now,
        updatedAt: now,
        status: "pending",
        serviceType: "dine_in",
        tableNumber: input.tableNumber,
        tableZone: zone,
        customerName,
        phone: input.phone?.trim() ?? "",
        address: `Mesa ${input.tableNumber} · ${zone}`,
        addressNotes: "Servicio en mesa · Local físico",
        paymentMethod: input.paymentMethod,
        items,
        subtotal,
        deliveryFee: 0,
        total: subtotal,
        etaMinutes: 22,
        waiter: input.waiter,
      };

      setState((prev) => ({
        ...prev,
        orders: [order, ...prev.orders],
      }));
      return order;
    },
    [state.orders, state.products],
  );

  /**
   * Cobra todas las comandas pendientes de una mesa con el medio elegido.
   * Devuelve el monto cobrado para poder confirmarlo en la interfaz.
   */
  const payTable = useCallback(
    (tableNumber: number, method: PaymentMethod): number => {
      const pending = state.orders.filter(
        (order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          !order.paidAt,
      );
      if (!pending.length) return 0;
      const amount = pending.reduce((sum, order) => sum + order.total, 0);
      const paidAt = Date.now();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          !order.paidAt
            ? {
                ...order,
                paidAt,
                paymentMethod: method,
                updatedAt: paidAt,
              }
            : order,
        ),
      }));
      return amount;
    },
    [state.orders],
  );

  /**
   * Cobra una sola comanda con el medio elegido. Se usa desde el detalle del
   * pedido en administración; las mesas siguen cobrándose con payTable.
   */
  const payOrder = useCallback(
    (orderId: string, method: PaymentMethod): number => {
      const order = state.orders.find((item) => item.id === orderId);
      if (!order || order.paidAt) return 0;
      const paidAt = Date.now();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((item) =>
          item.id === orderId
            ? {
                ...item,
                paidAt,
                paymentMethod: method,
                updatedAt: paidAt,
              }
            : item,
        ),
      }));
      return order.total;
    },
    [state.orders],
  );

  const reopenTable = useCallback(
    (tableNumber: number): boolean => {
      const hasPaid = state.orders.some(
        (order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt &&
          order.paidAt,
      );
      if (!hasPaid) return false;
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt
            ? { ...order, paidAt: undefined }
            : order,
        ),
      }));
      return true;
    },
    [state.orders],
  );

  /**
   * Libera una mesa solo cuando todas sus comandas ya fueron servidas y cobradas.
   * Evita que un mesero asigne una mesa que todavía está ocupada o con deuda.
   */
  const releaseTable = useCallback(
    (tableNumber: number): boolean => {
      const tableOrders = state.orders.filter(
        (order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt,
      );
      if (
        tableOrders.length === 0 ||
        tableOrders.some((order) => order.status !== "delivered") ||
        tableOrders.some((order) => !order.paidAt)
      ) {
        return false;
      }
      const releasedAt = Date.now();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((order) =>
          order.serviceType === "dine_in" &&
          order.tableNumber === tableNumber &&
          !order.tableReleasedAt
            ? { ...order, tableReleasedAt: releasedAt }
            : order,
        ),
      }));
      return true;
    },
    [state.orders],
  );

  const saveProduct = useCallback((product: Product) => {
    setState((prev) => {
      const exists = prev.products.some((item) => item.id === product.id);
      return {
        ...prev,
        products: exists
          ? prev.products.map((item) => (item.id === product.id ? product : item))
          : [product, ...prev.products],
      };
    });
  }, []);

  const deleteProduct = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.filter((product) => product.id !== id),
      cart: prev.cart.filter((line) => line.productId !== id),
    }));
  }, []);

  const toggleProductAvailability = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((product) =>
        product.id === id ? { ...product, available: !product.available } : product,
      ),
    }));
  }, []);

  const addStaffMember = useCallback((member: StaffMember) => {
    setState((prev) => ({ ...prev, staff: [member, ...prev.staff] }));
  }, []);

  const toggleStaffStatus = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      staff: prev.staff.map((member) => {
        if (member.id !== id) return member;
        const next =
          member.status === "active"
            ? "break"
            : member.status === "break"
              ? "off"
              : "active";
        return { ...member, status: next };
      }),
    }));
  }, []);

  const addReview = useCallback((review: Omit<Review, "id" | "createdAt">) => {
    setState((prev) => ({
      ...prev,
      reviews: [
        {
          ...review,
          id: `review-${Date.now()}`,
          createdAt: Date.now(),
        },
        ...prev.reviews,
      ].slice(0, 12),
    }));
  }, []);

  const resetDemo = useCallback(() => {
    setState((prev) => ({ ...createInitialState(), role: prev.role }));
  }, []);

  const productById = useCallback(
    (id: string) => state.products.find((product) => product.id === id),
    [state.products],
  );

  const activeOrder = useMemo(
    () => state.orders.find((order) => order.id === state.activeOrderId),
    [state.orders, state.activeOrderId],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      productById,
      activeOrder,
      cartItems: cartCount(state.cart),
      setRole,
      setTheme,
      trackOrder,
      setServiceMode,
      addToCart,
      setCartQuantity,
      removeCartLine,
      clearCart,
      placeOrder,
      placeTableOrder,
      releaseTable,
      payTable,
      payOrder,
      confirmOrderWhatsApp,
      reopenTable,
      updateOrderStatus,
      saveProduct,
      deleteProduct,
      toggleProductAvailability,
      addStaffMember,
      toggleStaffStatus,
      addReview,
      resetDemo,
    }),
    [
      state,
      productById,
      activeOrder,
      setRole,
      setTheme,
      trackOrder,
      setServiceMode,
      addToCart,
      setCartQuantity,
      removeCartLine,
      clearCart,
      placeOrder,
      placeTableOrder,
      releaseTable,
      payTable,
      payOrder,
      confirmOrderWhatsApp,
      reopenTable,
      updateOrderStatus,
      saveProduct,
      deleteProduct,
      toggleProductAvailability,
      addStaffMember,
      toggleStaffStatus,
      addReview,
      resetDemo,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}
