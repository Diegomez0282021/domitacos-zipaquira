import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Bike,
  Check,
  ChefHat,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  Flame,
  Home,
  Instagram,
  KeyRound,
  Landmark,
  Leaf,
  Loader2,
  MapPin,
  Megaphone,
  MessageCircle,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  Quote,
  Repeat2,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Timer,
  Trash2,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useApp } from "../store";
import {
  Brand,
  Modal,
  RoleSwitcher,
  StatusBadge,
  TacoMark,
  ThemeToggle,
  isModalBackInProgress,
  useToast,
} from "../components/UI";
import type {
  Branch,
  CartLine,
  Category,
  CustomerDetails,
  Order,
  PaymentMethod,
  Product,
  StoreInfo,
} from "../types";
import {
  CLIENT_DINE_IN_STEPS,
  CLIENT_STEPS,
  formatClock,
  money,
  orderEta,
  orderLocation,
  parseSchedule,
  statusLabelFor,
  statusProgress,
  timeAgo,
} from "../lib";
import { Cactus, PapelPicado, Pinata } from "../components/Fiesta";
import {
  AgaveIcon,
  ChileIcon,
  MaizeIcon,
  SalsaIcon,
  TacoIcon,
} from "../components/MexicanIcons";
import {
  buildGeneralWhatsAppLink,
  buildRestaurantOrderWhatsAppLink,
} from "../lib/whatsapp";
import { isWhatsappConfirmationVerified } from "../lib/whatsappConfirmation";
import {
  checkoutFingerprint,
  clearCheckoutIdempotencyKey,
  getCheckoutIdempotencyKey,
} from "../lib/orderIdempotency";
import { deliveryAddressError, requiresDeliveryInstructions } from "../lib/deliveryAddress";
import {
  evaluateDeliverySchedule,
  type DeliveryAvailability,
} from "../lib/deliverySchedule";
import { formatCountdown, hasUnconfirmedPendingOrder, orderConfirmationRemainingMs } from "../lib/orderLifecycle";
import { productGallery } from "../lib/productImage";
import { ZipaquiraAddressPicker } from "../components/ZipaquiraAddressPicker";
import {
  buildCartForRepeatOrder,
  hasUnavailableRepeatOrderItems,
  orderItemCount,
} from "../lib/orderActions";

const categories: Array<"Todos" | Category> = ["Todos", "Tacos", "Para compartir"];

const categoryIcons: Record<(typeof categories)[number], ReactNode> = {
  Todos: <AgaveIcon size={15} />,
  Tacos: <TacoIcon size={15} />,
  "Para compartir": <SalsaIcon size={15} />,
};

const badgeLabel = (badge?: string) => {
  if (!badge) return "";
  const value = badge.toLowerCase();
  if (value.includes("favorito")) return "Favorito";
  if (value.includes("pedido")) return "Más pedido";
  if (value.includes("nuevo")) return "Nuevo";
  return badge;
};

const shortCity = (city?: string) =>
  city?.split(",")[0]?.trim() || "Zipaquirá";

const eligibleBranches = (branches: Branch[]) =>
  branches
    .filter((branch) => branch.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

const paymentMethodOptions: Array<{
  id: PaymentMethod;
  title: string;
  detail: string;
  icon: ReactNode;
}> = [
  {
    id: "nequi",
    title: "Nequi",
    detail: "Transfiere al recibir",
    icon: <Smartphone size={20} />,
  },
  {
    id: "daviplata",
    title: "Daviplata",
    detail: "Transfiere al recibir",
    icon: <Smartphone size={20} />,
  },
  {
    id: "bancolombia",
    title: "Bancolombia",
    detail: "Transferencia al recibir",
    icon: <Landmark size={20} />,
  },
  {
    id: "llaves",
    title: "Llaves",
    detail: "Pago con Llaves al recibir",
    icon: <KeyRound size={20} />,
  },
  {
    id: "cash",
    title: "Efectivo",
    detail: "Paga cuando recibas",
    icon: <Banknote size={20} />,
  },
];

/** Importe con conteo animado y respeto por movimiento reducido. */
function AnimatedMoney({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  const previous = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      previous.current = value;
      return;
    }
    const from = previous.current;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / 480);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (value - from) * eased);
      setDisplay(next);
      if (progress < 1) {
        frame = window.requestAnimationFrame(step);
      } else {
        previous.current = value;
      }
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value]);

  return <>{money(display)}</>;
}

type ClientPage = "home" | "tracking";
const CLIENT_HISTORY_KEY = "__domitacosClientPage";
const CLIENT_SCROLL_KEY = "__domitacosScrollY";

/** Vuela la foto del producto desde el botón hasta el carrito del header. */
function flyProductToCart(product: Product, anchor: HTMLElement) {
  const cart = document.querySelector<HTMLElement>(".cart-button");
  if (!cart || !("animate" in Element.prototype)) return false;

  const start = anchor.getBoundingClientRect();
  const end = cart.getBoundingClientRect();
  const size = 46;
  const startX = start.left + start.width / 2 - size / 2;
  const startY = start.top + start.height / 2 - size / 2;
  const endX = end.left + end.width / 2;
  const endY = end.top + end.height / 2;
  const deltaX = endX - (startX + size / 2);
  const deltaY = endY - (startY + size / 2);

  const flyer = document.createElement("div");
  flyer.className = "fly-to-cart";
  flyer.style.left = `${startX}px`;
  flyer.style.top = `${startY}px`;
  flyer.style.width = `${size}px`;
  flyer.style.height = `${size}px`;

  const image = document.createElement("img");
  image.src = product.image;
  image.alt = "";
  flyer.appendChild(image);
  document.body.appendChild(flyer);

  const animation = flyer.animate(
    [
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      {
        transform: `translate(${deltaX * 0.55}px, ${deltaY * 0.55 - 48}px) scale(0.72) rotate(10deg)`,
        opacity: 0.95,
        offset: 0.55,
      },
      {
        transform: `translate(${deltaX}px, ${deltaY}px) scale(0.16)`,
        opacity: 0.12,
      },
    ],
    {
      duration: 620,
      easing: "cubic-bezier(0.2, 0.85, 0.2, 1)",
      fill: "forwards",
    },
  );

  const finish = () => {
    flyer.remove();
    cart.classList.add("is-bumping");
    window.setTimeout(() => cart.classList.remove("is-bumping"), 420);
  };

  animation.onfinish = finish;
  window.setTimeout(() => {
    if (flyer.isConnected) finish();
  }, 900);
  return true;
}

export default function ClientApp() {
  const {
    state,
    activeOrder,
    pendingOrder,
    cartItems,
    addToCart,
    ready,
    clearTrackingRequest,
    activeBranch,
    branchConfirmed,
    chooseBranch,
    storeInfo,
  } = useApp();
  const { notify } = useToast();
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [page, setPage] = useState<ClientPage>(() =>
    window.history.state?.[CLIENT_HISTORY_KEY] === "tracking" ? "tracking" : "home",
  );
  const [category, setCategory] = useState<(typeof categories)[number]>("Todos");
  const [query, setQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  // Pedido recuperado que se muestra en modo recibo dentro del checkout.
  const [recoveryOrder, setRecoveryOrder] = useState<Order | null>(null);
  // El "vuelo" del producto abre el carrito 650 ms después. Si el cliente ya
  // abrió el carrito o pasó al checkout, ese temporizador no debe reabrirlo
  // encima del pago.
  const cartOpenTimer = useRef<number | null>(null);

  const cancelCartOpenTimer = () => {
    if (cartOpenTimer.current !== null) {
      window.clearTimeout(cartOpenTimer.current);
      cartOpenTimer.current = null;
    }
  };

  const openCart = () => {
    cancelCartOpenTimer();
    setCartOpen(true);
  };

  const openRecoveredCheckout = (order: Order) => {
    cancelCartOpenTimer();
    setCartOpen(false);
    setRecoveryOrder(order);
    setCheckoutOpen(true);
  };

  useEffect(() => cancelCartOpenTimer, []);

  useEffect(() => {
    const current =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};
    if (current[CLIENT_HISTORY_KEY] !== page) {
      window.history.replaceState(
        { ...current, [CLIENT_HISTORY_KEY]: page },
        "",
        window.location.href,
      );
    }

    const restorePage = (event: PopStateEvent) => {
      // Modal Back restores its own history entry and closes the overlay;
      // don't also switch the page underneath it for the same event.
      if (isModalBackInProgress() || document.querySelector(".modal")) return;
      const nextPage: ClientPage =
        event.state?.[CLIENT_HISTORY_KEY] === "tracking" ? "tracking" : "home";
      setPage(nextPage);
      if (nextPage === "home") {
        const scrollY = Number(event.state?.[CLIENT_SCROLL_KEY] ?? 0);
        window.requestAnimationFrame(() => window.scrollTo(0, scrollY));
      }
    };

    window.addEventListener("popstate", restorePage);
    return () => window.removeEventListener("popstate", restorePage);
  }, []);

  useEffect(() => {
    if (!ready || page !== "tracking" || activeOrder) return;
    setPage("home");
    const current =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};
    window.history.replaceState(
      { ...current, [CLIENT_HISTORY_KEY]: "home" },
      "",
      window.location.href,
    );
  }, [ready, page, activeOrder]);

  const filteredProducts = useMemo(() => {
    return state.products.filter((product) => {
      const categoryMatch = category === "Todos" || product.category === category;
      const queryMatch =
        !query.trim() ||
        `${product.name} ${product.description}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      return categoryMatch && queryMatch;
    });
  }, [state.products, category, query]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (typing || document.querySelector(".modal")) return;

      if (event.key === "/" && page === "home") {
        event.preventDefault();
        const input = document.querySelector<HTMLInputElement>(".menu-search input");
        input?.focus();
        input?.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      if (event.key.toLowerCase() === "c" && !event.metaKey && !event.ctrlKey) {
        cancelCartOpenTimer();
        setCartOpen(true);
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [page]);

  const goHome = () => {
    const current =
      window.history.state && typeof window.history.state === "object"
        ? window.history.state
        : {};
    const hasOpenModal =
      checkoutOpen || cartOpen || selectedProduct !== null;

    if (
      page === "tracking" &&
      current[CLIENT_HISTORY_KEY] === "tracking" &&
      !hasOpenModal
    ) {
      window.history.back();
      return;
    }

    window.history.replaceState(
      { ...current, [CLIENT_HISTORY_KEY]: "home" },
      "",
      window.location.href,
    );
    setPage("home");
    const scrollY = Number(current[CLIENT_SCROLL_KEY] ?? 0);
    window.requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: "instant" }));
  };

  const goToSection = (id: string) => {
    if (page !== "home") {
      goHome();
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const openTracking = () => {
    const verifiedActiveOrder =
      activeOrder &&
      isWhatsappConfirmationVerified({
        confirmedAt: activeOrder.whatsappConfirmedAt,
        confirmedBy: activeOrder.whatsappConfirmedBy,
      });
    if (!verifiedActiveOrder && !pendingOrder) {
      notify(
        "El seguimiento estará disponible cuando el equipo valide el mensaje recibido.",
        "info",
      );
      return;
    }
    if (page !== "tracking") {
      const current =
        window.history.state && typeof window.history.state === "object"
          ? window.history.state
          : {};
      const homeState = {
        ...current,
        [CLIENT_HISTORY_KEY]: "home",
        [CLIENT_SCROLL_KEY]: window.scrollY,
      };
      window.history.replaceState(homeState, "", window.location.href);
      window.history.pushState(
        { ...homeState, [CLIENT_HISTORY_KEY]: "tracking" },
        "",
        window.location.href,
      );
    }
    setPage("tracking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    if (!state.trackingRequested) return;
    clearTrackingRequest();
    openTracking();
  }, [state.trackingRequested, clearTrackingRequest, activeOrder?.id, pendingOrder?.id]);

  const quickAdd = (
    product: Product,
    anchor?: HTMLElement,
    options: { openDrawer?: boolean } = {},
  ) => {
    const { openDrawer = true } = options;
    addToCart(product.id, 1);
    navigator.vibrate?.(8);
    notify(`${product.name} agregado al pedido`);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (anchor && !reducedMotion && flyProductToCart(product, anchor)) {
      if (openDrawer) {
        cancelCartOpenTimer();
        cartOpenTimer.current = window.setTimeout(() => {
          cartOpenTimer.current = null;
          setCartOpen(true);
        }, 650);
      }
    } else if (openDrawer) {
      openCart();
    }
  };

  return (
    <div className="client-app">
      <ClientHeader
        cartCount={cartItems}
        activeOrder={activeOrder}
        pendingOrder={pendingOrder}
        onCart={openCart}
        onTracking={openTracking}
        onMenu={() => goToSection("menu")}
        onStory={() => goToSection("story")}
        onHome={goHome}
        onBranch={() => setBranchModalOpen(true)}
      />
      {page === "home" && <PapelPicado />}

      {page === "home" ? (
        <main className="client-main">
          <Hero
            onOrder={() => goToSection("menu")}
            onStory={() => goToSection("story")}
          />

          {activeOrder && (
            <ActiveOrderBanner order={activeOrder} onTrack={openTracking} />
          )}

          {pendingOrder && pendingOrder.id !== activeOrder?.id && (
            <ActiveOrderBanner
              order={pendingOrder}
              recovered
              onTrack={() => openRecoveredCheckout(pendingOrder)}
            />
          )}

          <BranchNewsSection onOrder={() => goToSection("menu")} />

          <section className="menu-section" id="menu">
            <div className="menu-section__head">
              <div>
                <span className="eyebrow">
                  <span className="eyebrow__line" />
                  Nuestro menú
                </span>
                <h2>
                  Puro antojo, <em>recién hecho.</em>
                </h2>
              </div>
              <label className="menu-search">
                <Search size={17} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Busca tu antojo..."
                  aria-label="Buscar en el menú"
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label="Limpiar búsqueda">
                    <X size={14} />
                  </button>
                )}
              </label>
            </div>

            <div className="category-bar">
              <div className="category-bar__tabs" role="tablist" aria-label="Categorías del menú">
                {categories.map((item) => {
                  const count =
                    item === "Todos"
                      ? state.products.length
                      : state.products.filter((product) => product.category === item).length;
                  return (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={category === item}
                      data-category={item}
                      className={`category-pill ${category === item ? "is-active" : ""}`}
                      onClick={() => setCategory(item)}
                    >
                      {categoryIcons[item]}
                      {item}
                      <span>{count}</span>
                    </button>
                  );
                })}
              </div>
              <span className="category-bar__count">
                {filteredProducts.length}{" "}
                {filteredProducts.length === 1 ? "opción" : "opciones"}
              </span>
            </div>

            {filteredProducts.length ? (
              <div className="menu-grid">
                {filteredProducts.map((product, index) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    index={index}
                    onOpen={() => setSelectedProduct(product)}
                    onQuickAdd={(anchor) =>
                      quickAdd(product, anchor, { openDrawer: false })
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="menu-empty">
                <span className="menu-empty__illustration" aria-hidden="true">
                  <Cactus size={42} />
                  <Search size={20} />
                </span>
                <h3>No encontramos ese antojo</h3>
                <p>Prueba con otro nombre o cambia de categoría.</p>
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={() => {
                    setQuery("");
                    setCategory("Todos");
                  }}
                >
                  Ver todo el menú
                </button>
              </div>
            )}

            <div className="menu-footnote">
              <Sparkles size={15} />
              <span>
                Todo se prepara al momento. Si tienes una alergia o un antojo especial,
                déjanos una nota al agregar tu pedido.
              </span>
            </div>
          </section>

          <FlavorStrip />

          <ReviewsSection />

          <StorySection
            onOrder={() => goToSection("menu")}
            onQuickAdd={(anchor) => {
              const pastor = state.products.find(
                (product) => product.id === "pastor",
              );
              if (pastor) quickAdd(pastor, anchor);
            }}
          />
        </main>
      ) : (
        <TrackingPage
          order={activeOrder}
          pendingOrder={pendingOrder}
          onVerifyPending={() => {
            if (pendingOrder) openRecoveredCheckout(pendingOrder);
          }}
          onBack={goHome}
          onMenu={() => {
            goHome();
            window.setTimeout(() => goToSection("menu"), 80);
          }}
          onOpenCart={openCart}
        />
      )}

      <ClientFooter onMenu={() => goToSection("menu")} onTracking={openTracking} />

      <MobileNav
        page={page}
        activeOrder={activeOrder}
        pendingOrder={pendingOrder}
        onHome={goHome}
        onMenu={() => goToSection("menu")}
        onTracking={openTracking}
      />

      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAdd={(quantity, notes) => {
          if (!selectedProduct) return;
          addToCart(selectedProduct.id, quantity, notes);
          notify(`${selectedProduct.name} agregado al pedido`);
          setSelectedProduct(null);
          openCart();
        }}
      />

      <CartDrawer
        open={cartOpen}
        pendingOrder={pendingOrder}
        onOpenPending={() => {
          if (pendingOrder) openRecoveredCheckout(pendingOrder);
        }}
        onClose={() => {
          cancelCartOpenTimer();
          setCartOpen(false);
        }}
        onCheckout={() => {
          cancelCartOpenTimer();
          setCartOpen(false);
          setRecoveryOrder(null);
          setCheckoutOpen(true);
        }}
        onMenu={() => {
          cancelCartOpenTimer();
          setCartOpen(false);
          goToSection("menu");
        }}
      />

      <CheckoutFlow
        open={checkoutOpen}
        recoveryOrder={recoveryOrder}
        onClose={() => {
          setCheckoutOpen(false);
          setRecoveryOrder(null);
        }}
        onTrack={() => {
          setCheckoutOpen(false);
          setRecoveryOrder(null);
          openTracking();
        }}
        onHome={() => {
          setCheckoutOpen(false);
          setRecoveryOrder(null);
          goHome();
        }}
      />
      <BranchSwitcherModal
        open={!branchConfirmed || branchModalOpen}
        required={!branchConfirmed}
        branches={state.branches.length ? state.branches : []}
        activeBranchId={state.activeBranchId}
        activeBranch={activeBranch}
        storeInfo={storeInfo}
        cartCount={cartItems}
        onChoose={chooseBranch}
        onClose={() => setBranchModalOpen(false)}
      />
    </div>
  );
}

function ClientHeader({
  cartCount,
  activeOrder,
  pendingOrder,
  onCart,
  onTracking,
  onMenu,
  onStory,
  onHome,
  onBranch,
}: {
  cartCount: number;
  activeOrder: Order | undefined;
  pendingOrder: Order | undefined;
  onCart: () => void;
  onTracking: () => void;
  onMenu: () => void;
  onStory: () => void;
  onHome: () => void;
  onBranch: () => void;
}) {
  const { activeBranch, storeInfo } = useApp();
  const canInstall = !window.matchMedia("(display-mode: standalone)").matches;
  const branchName = activeBranch?.name ?? storeInfo.name;
  const branchLabel = branchName.replace(/^DomiTacos\s+/i, "");
  const pendingUnconfirmed = Boolean(
    pendingOrder &&
      !isWhatsappConfirmationVerified({
        confirmedAt: pendingOrder.whatsappConfirmedAt,
        confirmedBy: pendingOrder.whatsappConfirmedBy,
      }),
  );
  const pendingCount = orderItemCount(pendingOrder);
  // Si el carrito quedó vacío tras dejar un pedido pendiente, la bolsa debe
  // seguir mostrando ese pedido en lugar de aparecer vacía.
  const showPendingBadge =
    cartCount === 0 && pendingUnconfirmed && pendingCount > 0;
  const badgeCount = showPendingBadge ? pendingCount : cartCount;
  return (
    <header className="client-header">
      <div className="client-header__inner">
        <button type="button" className="brand-button" onClick={onHome} aria-label="Ir al inicio">
          <Brand />
        </button>

        <nav className="client-nav" aria-label="Navegación principal">
          <button type="button" onClick={onMenu}>
            Menú
          </button>
          <button type="button" onClick={onStory}>
            Nuestra cocina
          </button>
          <button type="button" onClick={onTracking} className="client-nav__tracking">
            Mi pedido
            {((activeOrder && activeOrder.status !== "delivered") ||
              pendingUnconfirmed) && (
              <span
                className={`live-dot ${pendingUnconfirmed ? "is-pending" : ""}`}
                aria-label={
                  pendingUnconfirmed
                    ? "Pedido pendiente por confirmar"
                    : "Pedido activo"
                }
              />
            )}
          </button>
        </nav>

        <div className="client-header__actions">
          <button
            type="button"
            className="location-chip location-chip--button"
            onClick={onBranch}
            title="Cambiar de sede"
            aria-label={`Sede actual: ${branchLabel}. Cambiar de sede`}
          >
            <MapPin size={15} />
            <span>
              <small>Tu sede</small>
              <strong>{branchLabel}</strong>
            </span>
            <em className="location-chip__change">Cambiar de sede</em>
            <ChevronDown size={14} />
          </button>
          <ThemeToggle />
          <div className="header-role">
            <RoleSwitcher />
          </div>
          {canInstall && (
            <button
              type="button"
              className="header-install"
              onClick={() => window.dispatchEvent(new Event("domitacos:install"))}
              aria-label="Instalar DomiTacos como aplicación"
              title="Instalar app"
            >
              <Download size={15} />
              <span>Instalar app</span>
            </button>
          )}
          <button
            type="button"
            className="cart-button"
            onClick={onCart}
            aria-label={`Mi pedido${
              pendingUnconfirmed
                ? `, tienes el pedido ${pendingOrder?.code} pendiente por confirmar`
                : ""
            }, ${showPendingBadge ? pendingCount : cartCount} ${
              (showPendingBadge ? pendingCount : cartCount) === 1
                ? "producto"
                : "productos"
            }`}
          >
            <span className="cart-button__bag">
              <ShoppingBag size={18} />
              {pendingUnconfirmed && !showPendingBadge && (
                <i className="cart-button__pending" aria-hidden="true" />
              )}
            </span>
            <span className="cart-button__label">Mi pedido</span>
            {badgeCount > 0 && (
              <span
                key={`${showPendingBadge ? "pending" : "cart"}-${badgeCount}`}
                className={`cart-button__count ${
                  showPendingBadge ? "is-pending" : ""
                }`}
              >
                {badgeCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

function FlavorStrip() {
  return (
    <section className="flavor-strip" aria-label="Lo que hace especial a DomiTacos">
      <div className="flavor-strip__intro">
        <span className="eyebrow">
          <span className="eyebrow__line" />
          Hecho en casa
        </span>
        <h2>
          Tres cosas que <em>no negociamos.</em>
        </h2>
      </div>
      <div className="flavor-strip__cards">
        <article className="flavor-card">
          <span className="flavor-card__prop flavor-card__prop--masa" aria-hidden="true">
            <MaizeIcon size={24} />
          </span>
          <div>
            <strong>Masa nixtamalizada</strong>
            <p>Tortillas suaves, hechas aquí cada mañana.</p>
          </div>
        </article>
        <article className="flavor-card">
          <span className="flavor-card__prop flavor-card__prop--avocado" aria-hidden="true">
            <Leaf size={24} />
          </span>
          <div>
            <strong>Aguacate del día</strong>
            <p>Cremoso y fresco, sin atajos ni conservadores.</p>
          </div>
        </article>
        <article className="flavor-card">
          <span className="flavor-card__prop flavor-card__prop--salsa" aria-hidden="true">
            <SalsaIcon size={24} />
          </span>
          <div>
            <strong>Salsas de la casa</strong>
            <p>Chile, tomate y mucho carácter mexicano.</p>
          </div>
        </article>
      </div>
    </section>
  );
}

function Hero({ onOrder, onStory }: { onOrder: () => void; onStory: () => void }) {
  const { activeBranch, storeInfo } = useApp();
  const city = shortCity(activeBranch?.city ?? storeInfo.city);
  const branchName = activeBranch?.name ?? storeInfo.name;
  return (
    <section className="hero">
      <div className="hero__inner">
        <div className="hero__copy">
          <span className="hero__eyebrow">
            <Flame size={13} />
            Taquería mexicana · {branchName}
          </span>
          <h1>
            Tacos con <em>alma mexicana</em>, directo a tu puerta.
          </h1>
          <p className="hero__lede">
            Masa nixtamalizada, carbón y salsas de la casa. Domicilios en{" "}
            {city}, recién hechos y bien empacados.
          </p>
          <div className="hero__actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={onOrder}>
              Ver el menú
              <ArrowRight size={18} />
            </button>
            <button type="button" className="btn btn--ghost btn--lg" onClick={onStory}>
              Nuestra cocina
            </button>
          </div>
          <div className="hero__meta">
            <div>
              <Star size={16} fill="currentColor" />
              <span>
                <strong>4.9 · 1.200+ pedidos</strong>
                <small>Lo mejor de la zona</small>
              </span>
            </div>
            <div>
              <Clock3 size={16} />
              <span>
                <strong>35–45 min</strong>
                <small>Entrega a domicilio</small>
              </span>
            </div>
            <div>
              <Bike size={16} />
              <span>
                <strong>{money(storeInfo.deliveryFee ?? 0)}</strong>
                <small>Domicilio {city}</small>
              </span>
            </div>
          </div>
        </div>

        <div className="hero__visual">
          <img
            src="images/pexels-8448332.jpg"
            alt="Tacos de birria recién hechos con consomé"
            loading="eager"
            decoding="async"
            fetchPriority="high"
          />
          <span className="hero__tag">
            <UtensilsCrossed size={14} />
            Hecho al carbón, todos los días
          </span>
        </div>
      </div>
    </section>
  );
}

function ActiveOrderBanner({
  order,
  onTrack,
  recovered = false,
}: {
  order: Order;
  onTrack: () => void;
  recovered?: boolean;
}) {
  const active = order.status !== "delivered";
  const dineIn = order.serviceType === "dine_in";
  const needsVerification = !order.whatsappConfirmedAt && order.status !== "delivered";
  return (
    <div className="active-order-wrap">
      <button type="button" className={`active-order ${dineIn ? "active-order--table" : ""}`} onClick={onTrack}>
        <span className={`active-order__icon ${active ? "is-live" : ""}`}>
          {dineIn ? (
            <UtensilsCrossed size={21} />
          ) : active ? (
            <Bike size={21} />
          ) : (
            <PackageCheck size={21} />
          )}
        </span>
        <span className="active-order__copy">
          <small>
            Pedido {order.code} · {dineIn ? orderLocation(order) : "a domicilio"} ·{" "}
            {recovered && needsVerification
              ? "recuperado · sin verificar por WhatsApp"
              : needsVerification
                ? "sin verificar por WhatsApp"
                : active
                  ? "en curso"
                  : "completado"}
          </small>
          <strong>
            {recovered && needsVerification
              ? "Recuperamos tu pedido pendiente. Ábrelo para verificarlo por WhatsApp."
              : needsVerification
                ? "Verifica tu pedido por WhatsApp para validarlo y evitar fraudes."
                : dineIn
                ? order.status === "delivered"
                  ? "Tu pedido fue servido en la mesa. ¡Buen provecho!"
                  : order.status === "ready"
                    ? `Tu pedido sale hacia la ${orderLocation(order)}.`
                    : `Estamos preparando todo para la ${orderLocation(order)}.`
                : order.status === "pending"
                  ? "Recibimos tu pedido. Ya entra a cocina."
                  : order.status === "preparing"
                    ? "Tus tacos están en la cocina."
                    : order.status === "ready"
                      ? "Tu pedido está listo para salir."
                      : order.status === "picked_up"
                        ? "Tu domiciliario recogió el pedido."
                        : order.status === "on_the_way"
                          ? "Tu pedido va en camino. ¡Ya casi!"
                          : "Tu pedido fue entregado. ¡Buen provecho!"}
          </strong>
        </span>
        <span className="active-order__meta">
          <StatusBadge status={order.status} serviceType={order.serviceType} />
          <span>
            {recovered && needsVerification
              ? "Abrir pedido"
              : active
                ? dineIn
                  ? "Servicio en mesa"
                  : `Llega en ~${order.etaMinutes} min`
                : "Ver detalle"}
            <ChevronRight size={15} />
          </span>
        </span>
      </button>
    </div>
  );
}

function ProductCard({
  product,
  index,
  onOpen,
  onQuickAdd,
}: {
  product: Product;
  index: number;
  onOpen: () => void;
  onQuickAdd: (anchor: HTMLElement) => void;
}) {
  const [justAdded, setJustAdded] = useState(false);
  const addedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    },
    [],
  );

  const handleQuickAdd = (anchor: HTMLElement) => {
    if (!product.available) return;
    onQuickAdd(anchor);
    setJustAdded(true);
    if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => {
      addedTimer.current = null;
      setJustAdded(false);
    }, 1500);
  };

  return (
    <article
      className={`product-card ${!product.available ? "is-unavailable" : ""} ${product.popular ? "product-card--highlight" : ""} ${justAdded ? "is-added" : ""}`}
      data-category={product.category}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      {product.available && (
        <button
          type="button"
          className="product-card__open"
          onClick={onOpen}
          aria-label={`Ver detalle de ${product.name}`}
        />
      )}
      <div className="product-card__media">
        <img
          src={product.image}
          alt={product.name}
          loading="lazy"
          decoding="async"
          onLoad={(event) => {
            event.currentTarget.classList.add("is-loaded");
            event.currentTarget.parentElement?.classList.add("media-loaded");
          }}
        />
        {product.badge && (
          <span className="product-card__badge">{badgeLabel(product.badge)}</span>
        )}
        {product.spicy > 0 && (
          <span className="product-card__spice" title={`Picante nivel ${product.spicy}`}>
            {Array.from({ length: product.spicy }).map((_, i) => (
              <Flame key={i} size={11} fill="currentColor" />
            ))}
          </span>
        )}
        {!product.available && <span className="product-card__soldout">Agotado hoy</span>}
        <span className="product-card__time">
          <Clock3 size={11} />
          {product.prepTime}
        </span>
      </div>
      <div className="product-card__body">
        <span className="product-card__category">{product.category}</span>
        <h3>{product.name}</h3>
        <p>{product.description}</p>
        <div className="product-card__foot">
          <span className="product-card__price">{money(product.price)}</span>
          <button
            type="button"
            className={`product-card__add ${justAdded ? "is-added" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              handleQuickAdd(event.currentTarget);
            }}
            disabled={!product.available}
            aria-label={
              justAdded
                ? `${product.name} agregado al pedido`
                : `Agregar ${product.name} al pedido`
            }
          >
            {justAdded ? <Check size={19} strokeWidth={2.6} /> : <Plus size={19} />}
          </button>
        </div>
      </div>
    </article>
  );
}

function ReviewsSection() {
  const { state, addReview, activeBranch, storeInfo } = useApp();
  const { notify } = useToast();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");

  const reviews = [...state.reviews]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 6);
  const city = shortCity(activeBranch?.city ?? storeInfo.city);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (comment.trim().length < 4) {
      notify("Cuéntanos un poco más para publicar tu reseña.", "info");
      return;
    }
    void addReview({
      name: name.trim() || "Cliente DomiTacos",
      rating,
      comment: comment.trim(),
    });
    notify("¡Gracias por compartir tu experiencia!");
    setName("");
    setRating(5);
    setComment("");
  };

  return (
    <section className="reviews" aria-label="Reseñas de clientes">
      <div className="reviews__head">
        <div>
          <span className="eyebrow">
            <span className="eyebrow__line" />
            Hecho en {city}
          </span>
          <h2>
            Vecinos que <em>vuelven.</em>
          </h2>
        </div>
        <div className="reviews__score">
          <span className="stars" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((star) => (
              <Star key={star} size={13} fill="currentColor" />
            ))}
          </span>
          <strong>4.9</strong>
          <small>1.200+ pedidos · Desde 2020</small>
        </div>
      </div>
      <div className="reviews__grid">
        {reviews.map((review) => {
          const initials = review.name
            .split(" ")
            .map((part) => part[0])
            .join("")
            .slice(0, 2)
            .toUpperCase();
          return (
            <article className="review-card" key={review.id}>
              <div className="review-card__head">
                <span className="review-card__avatar" aria-hidden="true">
                  {initials}
                </span>
                <span>
                  <strong>{review.name}</strong>
                  <small>{city}</small>
                </span>
                <Quote className="review-card__quote" size={18} aria-hidden="true" />
              </div>
              <span
                className="stars"
                aria-label={`${review.rating} de 5 estrellas`}
              >
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    size={12}
                    fill={review.rating >= star ? "currentColor" : "none"}
                  />
                ))}
              </span>
              <p>“{review.comment}”</p>
              <span className="review-card__tag">
                <BadgeCheck size={12} />
                {review.verified ? "Cliente verificado" : "Reseña de la comunidad"}
              </span>
            </article>
          );
        })}
      </div>

      <form className="review-form" onSubmit={handleSubmit}>
        <div className="review-form__head">
          <span className="review-form__icon" aria-hidden="true">
            <MessageCircle size={18} />
          </span>
          <div>
            <strong>Déjanos tu reseña</strong>
            <small>Cuéntanos cómo te fue. Es opcional.</small>
          </div>
        </div>
        <div className="review-form__rating" role="group" aria-label="Calificación">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              className={(hoverRating || rating) >= value ? "is-active" : ""}
              onClick={() => setRating(value)}
              onMouseEnter={() => setHoverRating(value)}
              onMouseLeave={() => setHoverRating(0)}
              onFocus={() => setHoverRating(value)}
              onBlur={() => setHoverRating(0)}
              aria-label={`${value} estrellas`}
              aria-pressed={rating === value}
            >
              <Star
                size={21}
                fill={(hoverRating || rating) >= value ? "currentColor" : "none"}
              />
            </button>
          ))}
        </div>
        <div className="review-form__fields">
          <label>
            <span>Tu nombre</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Opcional"
              maxLength={60}
            />
          </label>
          <label>
            <span>Tu reseña</span>
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="¿Qué te gustó de tu pedido?"
              rows={3}
              maxLength={280}
            />
          </label>
        </div>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={!comment.trim()}
        >
          Publicar reseña
          <ArrowRight size={16} />
        </button>
        {!comment.trim() && (
          <small className="review-form__hint">
            Escribe tu reseña para publicarla.
          </small>
        )}
      </form>
    </section>
  );
}

function StorySection({
  onOrder,
  onQuickAdd,
}: {
  onOrder: () => void;
  onQuickAdd: (anchor: HTMLElement) => void;
}) {
  const [justAdded, setJustAdded] = useState(false);
  const addedTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    },
    [],
  );

  const handleQuickAdd = (anchor: HTMLElement) => {
    onQuickAdd(anchor);
    setJustAdded(true);
    if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => {
      addedTimer.current = null;
      setJustAdded(false);
    }, 1600);
  };

  return (
    <section className="story" id="story">
      <div className="story__frame">
        <div className="story__quote">
          <span className="eyebrow eyebrow--light">
            <span className="eyebrow__line" />
            <AgaveIcon size={14} />
            Nuestra cocina
          </span>
          <blockquote>
            “El sabor de México sabe mejor cuando la mesa se <em>comparte.</em>”
          </blockquote>
          <p>
            En DomiTacos compartimos nuestra pasión por la cocina mexicana: el aroma del
            maíz, el picor del chile, el fuego de la plancha y esa costumbre de comer
            juntos. Cada pedido se prepara al momento para que la fiesta empiece desde el
            primer bocado.
          </p>
          <div className="story__signature">
            <span className="story__signature-avatar">
              <ChefHat size={19} />
            </span>
            <span>
              <strong>Mariana & Beto</strong>
              <small>Cocina · DomiTacos · Desde 2020</small>
            </span>
          </div>
          <button type="button" className="btn btn--cream" onClick={onOrder}>
            Probar la casa
            <ArrowRight size={17} />
          </button>
        </div>
        <div className="story__visual">
          <img
            src="images/pexels-37331926.jpg"
            alt="Tacos al pastor servidos en una mesa mexicana"
            loading="lazy"
          />
          <div className="story__stats">
            <div>
              <strong>100%</strong>
              <small>maíz nixtamal</small>
            </div>
            <div>
              <strong>Fresco</strong>
              <small>ingredientes del día</small>
            </div>
            <div>
              <strong>12</strong>
              <small>mesas para compartir</small>
            </div>
          </div>
          <button
            type="button"
            className={`story__quick-add ${justAdded ? "is-added" : ""}`}
            onClick={(event) => handleQuickAdd(event.currentTarget)}
            aria-label={
              justAdded
                ? "Taco al Pastor agregado al pedido"
                : "Agregar Taco al Pastor al pedido"
            }
          >
            {justAdded ? <Check size={18} strokeWidth={2.6} /> : <Plus size={18} />}
            <span>
              <small>{justAdded ? "Listo" : "Agrega a tu antojo"}</small>
              {justAdded ? "¡Agregado al pedido!" : "Taco al Pastor · $6.000"}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

function ProductModal({
  product,
  onClose,
  onAdd,
}: {
  product: Product | null;
  onClose: () => void;
  onAdd: (quantity: number, notes: string) => void;
}) {
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<number | null>(null);
  const gallery = useMemo(
    () => (product ? productGallery(product) : []),
    [product],
  );

  useEffect(() => {
    if (addedTimer.current !== null) {
      window.clearTimeout(addedTimer.current);
      addedTimer.current = null;
    }
    setAdded(false);
    if (product) {
      setQuantity(1);
      setNotes("");
      setActiveImageIndex(0);
    }
  }, [product]);

  useEffect(
    () => () => {
      if (addedTimer.current !== null) window.clearTimeout(addedTimer.current);
    },
    [],
  );

  if (!product) return null;

  const currentImageIndex = gallery.length
    ? Math.min(activeImageIndex, gallery.length - 1)
    : 0;
  const activeImage = gallery[currentImageIndex]?.url ?? product.image;
  const hasGallery = gallery.length > 1;
  const showPreviousImage = () => {
    if (!gallery.length) return;
    setActiveImageIndex(
      (current) => (Math.min(current, gallery.length - 1) - 1 + gallery.length) % gallery.length,
    );
  };
  const showNextImage = () => {
    if (!gallery.length) return;
    setActiveImageIndex(
      (current) => (Math.min(current, gallery.length - 1) + 1) % gallery.length,
    );
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      className="product-modal"
      label="Cerrar detalle del producto"
    >
      <button type="button" className="modal-close" onClick={onClose} aria-label="Cerrar">
        <X size={18} />
      </button>
      <div className={`product-modal__media ${hasGallery ? "has-gallery" : ""}`}>
        <img
          src={activeImage}
          alt={product.name}
          decoding="async"
        />
        {product.badge && (
          <span className="product-card__badge">{badgeLabel(product.badge)}</span>
        )}
        {hasGallery && (
          <>
            <button
              type="button"
              className="product-modal__gallery-nav product-modal__gallery-nav--prev"
              onClick={showPreviousImage}
              aria-label="Foto anterior"
            >
              <ArrowLeft size={18} />
            </button>
            <button
              type="button"
              className="product-modal__gallery-nav product-modal__gallery-nav--next"
              onClick={showNextImage}
              aria-label="Foto siguiente"
            >
              <ArrowRight size={18} />
            </button>
            <span className="product-modal__gallery-count">
              {currentImageIndex + 1} / {gallery.length}
            </span>
            <div className="product-modal__thumbs" aria-label="Fotos del producto">
              {gallery.map((image, index) => (
                <button
                  type="button"
                  key={image.id}
                  className={index === currentImageIndex ? "is-active" : ""}
                  onClick={() => setActiveImageIndex(index)}
                  aria-label={`Ver foto ${index + 1} de ${gallery.length}`}
                  aria-current={index === currentImageIndex ? "true" : undefined}
                >
                  <img src={image.url} alt="" />
                </button>
              ))}
            </div>
          </>
        )}
        <div className="product-modal__media-note">
          <Flame size={14} />
          Recién hecho para ti
        </div>
      </div>
      <div className="product-modal__body">
        <div className="product-modal__content">
          <span className="product-modal__category">{product.category}</span>
          <h2>{product.name}</h2>
          <div className="product-modal__rating">
            <span className="stars">
              {[0, 1, 2, 3, 4].map((star) => (
                <Star key={star} size={13} fill="currentColor" />
              ))}
            </span>
            <span>4.9 · 284 reseñas</span>
            <span className="dot-sep">·</span>
            <span>{product.prepTime}</span>
          </div>
          <p className="product-modal__description">{product.description}</p>
          <div className="product-modal__tags">
            <span>
              <MaizeIcon size={13} /> Masa artesanal
            </span>
            <span>
              <ChefHat size={13} /> Hecho al momento
            </span>
            <span>
              <UtensilsCrossed size={13} /> Mesa o domicilio
            </span>
            {product.spicy > 0 && (
              <span>
                <ChileIcon size={13} /> Picante {product.spicy === 1 ? "suave" : product.spicy === 2 ? "medio" : "alto"}
              </span>
            )}
          </div>

          <p className="product-modal__allergens">
            <ShieldCheck size={13} />
            Puede contener maíz, lácteos y cebolla. Si tienes una alergia, déjanos una
            nota.
          </p>

          <label className="notes-field">
            <span>¿Alguna observación?</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. sin cebolla, salsa aparte, tortilla bien dorada..."
              rows={3}
              maxLength={180}
            />
          </label>
        </div>

        <div className="product-modal__actions">
          <div className="quantity-stepper quantity-stepper--lg">
            <button
              type="button"
              onClick={() => setQuantity((value) => Math.max(1, value - 1))}
              aria-label="Quitar una unidad"
            >
              <Minus size={16} />
            </button>
            <span>{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((value) => Math.min(20, value + 1))}
              aria-label="Agregar una unidad"
            >
              <Plus size={16} />
            </button>
          </div>
          <button
            type="button"
            className={`btn btn--primary btn--grow ${added ? "is-added" : ""}`}
            disabled={added}
            onClick={() => {
              if (added) return;
              setAdded(true);
              const reducedMotion = window.matchMedia(
                "(prefers-reduced-motion: reduce)",
              ).matches;
              addedTimer.current = window.setTimeout(
                () => {
                  addedTimer.current = null;
                  onAdd(quantity, notes.trim());
                },
                reducedMotion ? 180 : 420,
              );
            }}
          >
            {added ? (
              <>
                <Check size={18} strokeWidth={2.6} />
                Agregado
              </>
            ) : (
              <>
                Agregar al pedido
                <span>{money(product.price * quantity)}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function LineNotesEditor({
  notes,
  compact = false,
  onSave,
}: {
  notes: string;
  compact?: boolean;
  onSave: (nextNotes: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(notes);

  useEffect(() => {
    if (!editing) setDraft(notes);
  }, [notes, editing]);

  const save = () => {
    onSave(draft.trim());
    setEditing(false);
  };

  const cancel = () => {
    setDraft(notes);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className={`line-note-editor ${compact ? "line-note-editor--compact" : ""}`}>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ej. sin cebolla, salsa aparte..."
          rows={2}
          maxLength={180}
          autoFocus
          aria-label="Observaciones del producto"
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              save();
            }
            if (event.key === "Escape") cancel();
          }}
        />
        <div className="line-note-editor__actions">
          <button type="button" className="line-note-editor__save" onClick={save}>
            <Check size={12} />
            Guardar
          </button>
          <button type="button" className="line-note-editor__cancel" onClick={cancel}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  if (notes) {
    return (
      <p className={`cart-line__notes ${compact ? "cart-line__notes--compact" : ""}`}>
        <MessageCircle size={11} />
        <span>{notes}</span>
        <button type="button" className="line-note-edit" onClick={() => setEditing(true)}>
          Editar
        </button>
      </p>
    );
  }

  return (
    <button
      type="button"
      className={`line-note-add ${compact ? "line-note-add--compact" : ""}`}
      onClick={() => setEditing(true)}
    >
      <MessageCircle size={11} />
      Agregar observación
    </button>
  );
}

function useDeliveryScheduleAvailability(hours: string): DeliveryAvailability {
  const [availability, setAvailability] = useState(() =>
    evaluateDeliverySchedule(hours),
  );

  useEffect(() => {
    const update = () => setAvailability(evaluateDeliverySchedule(hours));
    update();
    const interval = window.setInterval(update, 60_000);
    return () => window.clearInterval(interval);
  }, [hours]);

  return availability;
}

function deliveryClosedNote(
  availability: DeliveryAvailability,
  inCart: boolean,
): string {
  if (!availability.valid) return availability.message;
  return inCart
    ? `${availability.message} Puedes seguir agregando a tu pedido: se guarda en tu carrito y podrás enviarlo cuando abramos.`
    : `${availability.message} Puedes volver al menú y seguir agregando a tu pedido; podrás continuar cuando abramos.`;
}

function deliveryWaitButtonLabel(availability: DeliveryAvailability): string {
  if (!availability.valid) return "Domicilios no disponibles por ahora";
  return availability.nextOpeningLabel
    ? `Podrás pedir ${availability.nextOpeningLabel}`
    : "Domicilios cerrados por ahora";
}

function CartDrawer({
  open,
  pendingOrder,
  onOpenPending,
  onClose,
  onCheckout,
  onMenu,
}: {
  open: boolean;
  pendingOrder?: Order;
  onOpenPending: () => void;
  onClose: () => void;
  onCheckout: () => void;
  onMenu: () => void;
}) {
  const { state, storeInfo, setCartQuantity, setCartLineNotes, removeCartLine } = useApp();
  const { notify } = useToast();
  const [suggestionAdded, setSuggestionAdded] = useState(false);
  const suggestionTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (suggestionTimer.current !== null) window.clearTimeout(suggestionTimer.current);
    },
    [],
  );

  const addNachosSuggestion = () => {
    const nachos = state.products.find((item) => item.id === "nachos");
    if (!nachos || !nachos.available) {
      notify("Los nachos no están disponibles en este momento.", "info");
      return;
    }
    const existing = state.cart.find(
      (line) => line.productId === "nachos" && line.notes === "",
    );
    setCartQuantity("nachos", (existing?.quantity ?? 0) + 1);
    navigator.vibrate?.(8);
    notify("Nachos para compartir agregados al pedido");
    setSuggestionAdded(true);
    if (suggestionTimer.current !== null) window.clearTimeout(suggestionTimer.current);
    suggestionTimer.current = window.setTimeout(() => {
      suggestionTimer.current = null;
      setSuggestionAdded(false);
    }, 1600);
  };

  const lines = state.cart
    .map((line) => {
      const product = state.products.find((item) => item.id === line.productId);
      return product ? { ...line, product } : null;
    })
    .filter((line): line is CartLine & { product: Product } => line !== null);
  const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  // El panel del cliente trabaja solo con domicilios.
  const deliveryFee = subtotal === 0 ? 0 : (storeInfo.deliveryFee ?? 0);
  // El horario de domicilios controla si el cliente puede seguir con el pago.
  const availability = useDeliveryScheduleAvailability(storeInfo.hours);

  return (
    <Modal
      open={open}
      onClose={onClose}
      position="right"
      className="cart-panel"
      label="Cerrar carrito"
    >
      <div className="cart-panel__head">
        <div>
          <span className="eyebrow eyebrow--small">Tu pedido</span>
          <h2>
            {lines.length
              ? (() => {
                  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
                  return `${count} ${count === 1 ? "taco y antojo" : "tacos y antojos"}`;
                })()
              : "Tu antojo empieza aquí"}
          </h2>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar carrito">
          <X size={19} />
        </button>
      </div>

      {lines.length === 0 ? (
        <div className="cart-empty">
          <span
            className={`cart-empty__icon ${pendingOrder ? "cart-empty__icon--pending" : ""}`}
          >
            {pendingOrder ? <Clock3 size={40} /> : <TacoMark size={44} />}
          </span>
          {pendingOrder ? (
            <>
              <h3>Tu pedido sigue aquí</h3>
              <p>
                Tienes el pedido <strong>{pendingOrder.code}</strong> por{" "}
                {money(pendingOrder.total)}
                {isWhatsappConfirmationVerified({
                  confirmedAt: pendingOrder.whatsappConfirmedAt,
                  confirmedBy: pendingOrder.whatsappConfirmedBy,
                })
                  ? ", en curso."
                  : " pendiente de validación por WhatsApp."}
              </p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={onOpenPending}
              >
                {isWhatsappConfirmationVerified({
                  confirmedAt: pendingOrder.whatsappConfirmedAt,
                  confirmedBy: pendingOrder.whatsappConfirmedBy,
                })
                  ? "Ver mi pedido"
                  : "Verificar por WhatsApp"}
                <ArrowRight size={16} />
              </button>
              <button type="button" className="link-button" onClick={onMenu}>
                Sumar más antojos
              </button>
            </>
          ) : (
            <>
              <h3>Tu carrito está vacío</h3>
              <p>Agrega unos tacos y te los llevamos calientitos.</p>
              <button type="button" className="btn btn--primary" onClick={onMenu}>
                Explorar el menú
                <ArrowRight size={16} />
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {!availability.open ? (
            <div
              className={`delivery-schedule-note ${
                availability.valid ? "is-closed" : "is-invalid"
              }`}
            >
              <Clock3 size={14} />
              <span>{deliveryClosedNote(availability, true)}</span>
            </div>
          ) : null}
          <div className="free-shipping free-shipping--fee">
            <div className="free-shipping__top">
              <span>
                <Bike size={14} />
                Domicilio {shortCity(storeInfo.city)}
              </span>
              <strong>{money(storeInfo.deliveryFee ?? 0)}</strong>
            </div>
            <p className="free-shipping__hint">
              Costo fijo de domicilio · Se suma al total del pedido
            </p>
          </div>

          <div className="cart-lines">
            {lines.map((line) => (
              <div className="cart-line" key={`${line.productId}-${line.notes}`}>
                <img
                  src={line.product.image}
                  alt={line.product.name}
                  loading="lazy"
                  decoding="async"
                />
                <div className="cart-line__body">
                  <div className="cart-line__top">
                    <span>
                      <strong>{line.product.name}</strong>
                      <small>{money(line.product.price)} c/u</small>
                    </span>
                    <button
                      type="button"
                      className="cart-line__remove"
                      onClick={() => removeCartLine(line.productId, line.notes)}
                      aria-label={`Quitar ${line.product.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <LineNotesEditor
                    notes={line.notes}
                    onSave={(nextNotes) =>
                      setCartLineNotes(line.productId, line.notes, nextNotes)
                    }
                  />
                  <div className="cart-line__bottom">
                    <div className="quantity-stepper">
                      <button
                        type="button"
                        onClick={() =>
                          setCartQuantity(
                            line.productId,
                            line.quantity - 1,
                            line.notes,
                          )
                        }
                        aria-label="Quitar una unidad"
                      >
                        <Minus size={13} />
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCartQuantity(
                            line.productId,
                            line.quantity + 1,
                            line.notes,
                          )
                        }
                        aria-label="Agregar una unidad"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    <strong>{money(line.product.price * line.quantity)}</strong>
                  </div>
                </div>
              </div>
            ))}

            <div className="cart-suggestion">
              <span className="cart-suggestion__icon">
                <Sparkles size={16} />
              </span>
              <span>
                <small>Completa el antojo</small>
                <strong>Agrega unos nachos para compartir</strong>
              </span>
              <button
                type="button"
                className={suggestionAdded ? "is-added" : ""}
                onClick={addNachosSuggestion}
                disabled={suggestionAdded}
                aria-label={
                  suggestionAdded
                    ? "Nachos para compartir agregados al pedido"
                    : "Agregar nachos para compartir al pedido"
                }
              >
                {suggestionAdded ? (
                  <>
                    <Check size={14} strokeWidth={2.6} />
                    Agregado
                  </>
                ) : (
                  "+ $28.000"
                )}
              </button>
            </div>
          </div>

          <div className="cart-summary">
            <div>
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>
            <div>
              <span>Domicilio</span>
              <strong>{money(deliveryFee)}</strong>
            </div>
            <div className="cart-summary__total">
              <span>Total</span>
              <strong>{money(subtotal + deliveryFee)}</strong>
            </div>
            <p>
              <Clock3 size={13} /> Llega en 35–45 min · Pago al recibir
            </p>
            <button
              type="button"
              className={`btn btn--primary btn--lg btn--full ${
                !availability.open ? "btn--delivery-wait" : ""
              }`}
              onClick={onCheckout}
              disabled={!availability.open}
            >
              {availability.open ? (
                <>
                  Ir a pagar
                  <ArrowRight size={17} />
                </>
              ) : (
                <>
                  <Clock3 size={16} />
                  {deliveryWaitButtonLabel(availability)}
                </>
              )}
            </button>
            <button type="button" className="link-button" onClick={onMenu}>
              Seguir agregando antojos
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

function placeOrderErrorMessage(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : "No se pudo conectar con la base de datos.";
  if (/Los domicilios están cerrados en este momento|No pudimos validar el horario de domicilios/.test(message)) {
    return message;
  }
  if (/enum payment_method|invalid input value for enum/i.test(message)) {
    return "El método de pago elegido aún no está habilitado en la base de datos. Elige Efectivo o pide al equipo que active los demás métodos.";
  }
  if (/Se requiere una sesión|anonymous|acceso anónimo/i.test(message)) {
    return "Tu sesión de cliente no está activa. Recarga la página e inténtalo de nuevo.";
  }
  if (/Producto no disponible|no tiene productos/i.test(message)) {
    return "Uno de los productos ya no está disponible. Revisa tu pedido e inténtalo de nuevo.";
  }
  if (/row-level security|permission denied|42501/i.test(message)) {
    return "La base de datos rechazó el pedido por permisos. Avisa al equipo para revisar la configuración.";
  }
  if (/Failed to fetch|network|fetch/i.test(message)) {
    return "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.";
  }
  return `No pudimos registrar el pedido: ${message}`;
}

function CheckoutFlow({
  open,
  recoveryOrder,
  onClose,
  onTrack,
  onHome,
}: {
  open: boolean;
  recoveryOrder?: Order | null;
  onClose: () => void;
  onTrack: () => void;
  onHome: () => void;
}) {
  const { state, storeInfo, placeOrder, setCartLineNotes, cancelPendingOrder, pendingOrder } =
    useApp();
  const { notify } = useToast();
  // Solo el checkout de clientes pide a domicilio: el horario de la sucursal
  // controla si puede confirmar el pedido.
  const availability = useDeliveryScheduleAvailability(storeInfo.hours);
  const [step, setStep] = useState<1 | 2>(1);
  const [details, setDetails] = useState<CustomerDetails>(state.customer);
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [tipPercent, setTipPercent] = useState(0);
  const [deliveryMode, setDeliveryMode] = useState<"asap" | "scheduled">("asap");
  const [scheduledTime, setScheduledTime] = useState("19:00");
  const [addressAttempts, setAddressAttempts] = useState(0);
  const [addressHintShown, setAddressHintShown] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const pendingErrorFocus = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const [successOrder, setSuccessOrder] = useState<Order | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [pendingConflictOpen, setPendingConflictOpen] = useState(false);
  const [pendingBusy, setPendingBusy] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(() =>
    window.matchMedia("(min-width: 761px)").matches,
  );
  const liveSuccessOrder = successOrder
    ? state.orders.find((item) => item.id === successOrder.id) ?? successOrder
    : null;
  const successConfirmed = Boolean(
    liveSuccessOrder &&
      isWhatsappConfirmationVerified({
        confirmedAt: liveSuccessOrder.whatsappConfirmedAt,
        confirmedBy: liveSuccessOrder.whatsappConfirmedBy,
      }),
  );
  const needsWhatsAppConfirmation = Boolean(successOrder && !successConfirmed);

  const guardedClose = () => {
    if (needsWhatsAppConfirmation) {
      setExitConfirmOpen(true);
      return;
    }
    onClose();
  };

  const guardedHome = () => {
    if (needsWhatsAppConfirmation) {
      setExitConfirmOpen(true);
      return;
    }
    onHome();
  };

  const leavePending = () => {
    setExitConfirmOpen(false);
    notify(
      "Tu pedido queda pendiente de validación. Puedes retomarlo desde el banner.",
      "info",
    );
    onClose();
  };

  const cancelAndExit = async (restoreCart: boolean): Promise<boolean> => {
    if (!successOrder) return false;
    const ok = await cancelPendingOrder(successOrder.id, restoreCart);
    if (ok) {
      notify(
        restoreCart
          ? "Pedido cancelado. Tus productos volvieron al carrito."
          : "Pedido cancelado.",
        "success",
      );
      setSuccessOrder(null);
      onClose();
    }
    return ok;
  };

  const pendingOrderConfirmed = Boolean(
    pendingOrder &&
      isWhatsappConfirmationVerified({
        confirmedAt: pendingOrder.whatsappConfirmedAt,
        confirmedBy: pendingOrder.whatsappConfirmedBy,
      }),
  );

  const discardPendingAndContinue = async () => {
    if (!pendingOrder || pendingBusy) return;
    setPendingBusy(true);
    const ok = await cancelPendingOrder(pendingOrder.id, false);
    setPendingBusy(false);
    if (ok) {
      notify("Pedido pendiente cancelado. Puedes continuar con el nuevo.", "success");
      setPendingConflictOpen(false);
      setStep(2);
    }
  };

  useEffect(() => {
    if (open) {
      setStep(1);
      setDetails({
        ...state.customer,
        // El selector de Google arranca vacío: no reutilizamos una dirección
        // guardada que el cliente no puede ver ni revisar.
        address: "",
        addressLatitude: undefined,
        addressLongitude: undefined,
        serviceType: "delivery",
        tableNumber: undefined,
        tableZone: undefined,
        paymentNotes: "",
      });
      setPayment("cash");
      setErrors({});
      setLoading(false);
      submittingRef.current = false;
      setSuccessOrder(null);
      setExitConfirmOpen(false);
      setPendingConflictOpen(false);
      setPendingBusy(false);
      setSummaryOpen(window.matchMedia("(min-width: 761px)").matches);
      setTipPercent(0);
      setDeliveryMode("asap");
      setScheduledTime("19:00");
      setAddressAttempts(0);
      setAddressHintShown(false);
      if (recoveryOrder) {
        // Recuperación: mostramos el recibo del pedido pendiente guardado en
        // el servidor sin volver a crearlo.
        setStep(2);
        setSuccessOrder(recoveryOrder);
      }
    }
    // Only reset when the checkout is opened, not on every cart change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const lines = state.cart
    .map((line) => {
      const product = state.products.find((item) => item.id === line.productId);
      return product ? { ...line, product } : null;
    })
    .filter((line): line is CartLine & { product: Product } => line !== null);
  const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  // El cliente solo puede pedir a domicilio.
  const deliveryFee = subtotal === 0 ? 0 : (storeInfo.deliveryFee ?? 0);
  const tipAmount = Math.round((subtotal * tipPercent) / 100);
  const total = subtotal + deliveryFee + tipAmount;

  const validateDetails = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (details.name.trim().length < 3) next.name = "Cuéntanos a nombre de quién va el pedido.";
    if (details.phone.replace(/\D/g, "").length < 7)
      next.phone = "El teléfono es obligatorio para llamarte si hay algún problema.";
    const address = details.address.trim();
    const addressError = deliveryAddressError({
      address,
      latitude: details.addressLatitude,
      longitude: details.addressLongitude,
    });
    if (addressError) next.address = addressError;
    if (
      details.serviceType === "delivery" &&
      (!Number.isFinite(details.addressLatitude) ||
        !Number.isFinite(details.addressLongitude))
    ) {
      next.address =
        "Selecciona una dirección sugerida para confirmar que tu domicilio está dentro de la zona de entrega.";
    }
    if (
      requiresDeliveryInstructions(address) &&
      details.addressNotes.trim().length < 3
    ) {
      next.addressNotes =
        "Agrega torre, apartamento, bloque, piso o una referencia de ingreso.";
    }
    setErrors(next);
    return next;
  };

  // Después de validar, lleva la vista al primer campo con error y lo resalta.
  useEffect(() => {
    const key = pendingErrorFocus.current;
    if (!key) return;
    const container = document.getElementById(`checkout-${key}`);
    if (!container) return;
    pendingErrorFocus.current = null;

    container.scrollIntoView({ behavior: "smooth", block: "center" });
    container.classList.remove("attention-flash");
    // Reinicia la animación aunque se haga clic varias veces seguidas.
    void (container as HTMLElement).offsetWidth;
    container.classList.add("attention-flash");
    window.setTimeout(
      () => container.classList.remove("attention-flash"),
      1400,
    );

    const target =
      container.querySelector<HTMLElement>("input, textarea") ??
      container.querySelector<HTMLElement>("gmp-place-autocomplete");
    target?.focus({ preventScroll: true });
  }, [errors, step]);

  const focusFirstError = (nextErrors: Record<string, string>) => {
    pendingErrorFocus.current =
      ["name", "phone", "address", "addressNotes"].find(
        (key) => nextErrors[key],
      ) ?? null;
  };

  const handleAddressChange = useCallback(
    (selection: {
      address: string;
      latitude: number;
      longitude: number;
    }) => {
      setDetails((prev) => ({
        ...prev,
        address: selection.address,
        addressLatitude: selection.latitude,
        addressLongitude: selection.longitude,
      }));
      setAddressAttempts(0);
      setAddressHintShown(false);
      setErrors((prev) => {
        const next = { ...prev };
        delete next.address;
        return next;
      });
    },
    [],
  );

  const handleAddressInput = useCallback((address: string) => {
    setDetails((prev) => ({
      ...prev,
      address,
      addressLatitude: undefined,
      addressLongitude: undefined,
    }));
  }, []);

  useEffect(() => {
    if (addressAttempts < 2 || addressHintShown) return;
    notify(
      "Selecciona una dirección sugerida para confirmar que tu domicilio está dentro de la zona de entrega.",
      "info",
    );
    setAddressHintShown(true);
  }, [addressAttempts, addressHintShown, notify]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading || submittingRef.current) return;
    if (!availability.open) {
      notify(availability.message, "error");
      return;
    }

    if (step === 1) {
      const nextErrors = validateDetails();
      if (Object.keys(nextErrors).length === 0) {
        if (hasUnconfirmedPendingOrder(pendingOrder, Date.now())) {
          setPendingConflictOpen(true);
          return;
        }
        setStep(2);
      } else {
        focusFirstError(nextErrors);
        if (
          details.serviceType === "delivery" &&
          (!Number.isFinite(details.addressLatitude) ||
            !Number.isFinite(details.addressLongitude))
        ) {
          setAddressAttempts((attempts) => attempts + 1);
        }
      }
      return;
    }

    if (!lines.length) {
      notify("Tu pedido está vacío. Agrega productos antes de confirmar.", "error");
      return;
    }

    // Se vuelve a validar antes de enviar: si el cliente editó sus datos y
    // volvió al pago, no se crea un pedido incompleto.
    const nextErrors = validateDetails();
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      setStep(1);
      notify("Revisa los datos obligatorios para continuar.", "error");
      return;
    }

    // Evita pedidos duplicados por doble clic o doble envío del formulario.
    submittingRef.current = true;
    setLoading(true);

    const deliveryNote =
      deliveryMode === "scheduled" && scheduledTime
        ? `Entrega programada ${scheduledTime}${details.addressNotes ? ` · ${details.addressNotes}` : ""}`
        : details.addressNotes;

    const address = details.address.trim();
    const addressWithCity = /zipaquir/i.test(address)
      ? address
      : `${address}, ${storeInfo.city}`;
    const orderCustomer: CustomerDetails = {
      ...details,
      serviceType: "delivery",
      address: addressWithCity,
      tableNumber: undefined,
      tableZone: undefined,
      addressNotes: deliveryNote,
    };

    // La misma huella produce la misma clave en reintentos y recargas del
    // mismo intento; el servidor devuelve el primer pedido si ya se creó.
    const fingerprint = checkoutFingerprint({
      serviceType: "delivery",
      tableNumber: null,
      customerName: orderCustomer.name,
      phone: orderCustomer.phone,
      address: orderCustomer.address,
      addressNotes: orderCustomer.addressNotes,
      addressLatitude: orderCustomer.addressLatitude,
      addressLongitude: orderCustomer.addressLongitude,
      paymentMethod: payment,
      tip: tipAmount,
      etaMinutes: 38,
      items: state.cart.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        notes: line.notes,
      })),
    });
    const idempotencyKey = getCheckoutIdempotencyKey(fingerprint);

    try {
      const created = await placeOrder(
        orderCustomer,
        payment,
        tipAmount,
        idempotencyKey,
      );
      if (created) {
        clearCheckoutIdempotencyKey(idempotencyKey);
        setSuccessOrder(created);
        notify("Pedido registrado. Verifícalo por WhatsApp para validarlo", "info");
      } else {
        notify(
          "No pudimos registrar el pedido. Revisa tu carrito e inténtalo de nuevo.",
          "error",
        );
      }
    } catch (error) {
      notify(placeOrderErrorMessage(error), "error");
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={guardedClose}
      position="full"
      className="checkout-modal"
      label="Cerrar checkout"
    >
      <div className="checkout-topbar">
        <button
          type="button"
          className="brand-button"
          onClick={successOrder ? guardedHome : onHome}
          aria-label="Ir al inicio"
        >
          <Brand />
        </button>
        <div className="checkout-steps">
          {!successOrder && (
            <>
              <span className={step === 1 ? "is-current" : "is-done"}>
                <i>{step > 1 ? <Check size={11} /> : "1"}</i>
                Entrega
              </span>
              <span className="checkout-steps__line" />
              <span className={step === 2 ? "is-current" : ""}>
                <i>2</i>
                Pago
              </span>
            </>
          )}
          {successOrder && (
            <span className="is-current">
              <i>
                <Check size={11} />
              </i>
              {successConfirmed ? "Confirmado" : "Recibido"}
            </span>
          )}
        </div>
        <button type="button" className="icon-button" onClick={guardedClose} aria-label="Cerrar checkout">
          <X size={19} />
        </button>
      </div>

      {exitConfirmOpen &&
        createPortal(
          <div
            className="checkout-exit"
            role="dialog"
            aria-modal="true"
            aria-label="Salir del pedido pendiente"
          >
            <div className="checkout-exit__card">
              <span className="checkout-exit__icon">
                <ShieldCheck size={20} />
              </span>
              <h2>Tu pedido aún no está confirmado</h2>
              <p>
                Puedes dejarlo pendiente para retomarlo desde el banner, o
                cancelarlo y volver al carrito con tus productos.
              </p>
              <div className="checkout-exit__actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => setExitConfirmOpen(false)}
                >
                  Seguir verificando
                </button>
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={leavePending}
                >
                  Dejar pendiente y salir
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setExitConfirmOpen(false);
                    void cancelAndExit(true);
                  }}
                >
                  Cancelar pedido y volver al carrito
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {pendingConflictOpen && pendingOrder &&
        createPortal(
          <div
            className="checkout-exit"
            role="dialog"
            aria-modal="true"
            aria-label="Pedido pendiente"
          >
            <div className="checkout-exit__card">
              <span className="checkout-exit__icon">
                <Clock3 size={20} />
              </span>
              <h2>
                {pendingOrderConfirmed
                  ? "Tu pedido pendiente ya fue confirmado"
                  : "Ya tienes un pedido pendiente"}
              </h2>
              <p>
                El pedido <strong>{pendingOrder.code}</strong> ·{" "}
                {money(pendingOrder.total)}.{" "}
                {pendingOrderConfirmed
                  ? "El equipo ya validó tu WhatsApp."
                  : "Está esperando la validación por WhatsApp."}{" "}
                ¿Qué quieres hacer?
              </p>
              <div className="checkout-exit__actions">
                {pendingOrderConfirmed ? (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => {
                        setPendingConflictOpen(false);
                        setSuccessOrder(pendingOrder);
                        setStep(2);
                      }}
                    >
                      Ver mi pedido
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline"
                      onClick={() => {
                        setPendingConflictOpen(false);
                        setStep(2);
                      }}
                    >
                      Hacer otro pedido
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => {
                        setPendingConflictOpen(false);
                        setSuccessOrder(pendingOrder);
                        setStep(2);
                      }}
                    >
                      Verificar mi pedido pendiente
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline"
                      onClick={() => void discardPendingAndContinue()}
                      disabled={pendingBusy}
                    >
                      {pendingBusy
                        ? "Cancelando…"
                        : "Descartar el pendiente y continuar"}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => setPendingConflictOpen(false)}
                      disabled={pendingBusy}
                    >
                      Cancelar
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {successOrder ? (
        <OrderSuccess
          order={successOrder}
          onTrack={onTrack}
          onHome={guardedHome}
          onCancelOrder={cancelAndExit}
        />
      ) : (
        <form className="checkout-body" onSubmit={handleSubmit} aria-busy={loading}>
          <div className="checkout-main">
            <button type="button" className="back-link" onClick={step === 1 ? onClose : () => setStep(1)}>
              <ArrowLeft size={15} />
              {step === 1 ? "Volver al menú" : "Datos de entrega"}
            </button>

            {step === 1 ? (
              <div className="checkout-section">
                <span className="eyebrow eyebrow--small">Paso 1 de 2</span>
                <h1>¿A dónde llevamos el antojo?</h1>
                <p className="checkout-section__lede">
                  Usaremos estos datos para coordinar tu entrega a domicilio. Tú decides
                  si quieres recibir el pedido en la puerta o en portería.
                </p>

                {!availability.open ? (
                  <div
                    className={`delivery-schedule-note ${
                      availability.valid ? "is-closed" : "is-invalid"
                    }`}
                  >
                    <Clock3 size={14} />
                    <span>{deliveryClosedNote(availability, false)}</span>
                  </div>
                ) : null}

                <div className="delivery-window">
                    <div className="delivery-window__copy">
                      <span>¿Cuándo lo quieres?</span>
                      <small>Elige lo antes posible o programa tu entrega.</small>
                    </div>
                    <div className="delivery-window__options">
                      <button
                        type="button"
                        className={deliveryMode === "asap" ? "is-active" : ""}
                        onClick={() => setDeliveryMode("asap")}
                        aria-pressed={deliveryMode === "asap"}
                      >
                        Lo antes posible
                      </button>
                      <button
                        type="button"
                        className={deliveryMode === "scheduled" ? "is-active" : ""}
                        onClick={() => setDeliveryMode("scheduled")}
                        aria-pressed={deliveryMode === "scheduled"}
                      >
                        Programar
                      </button>
                    </div>
                    {deliveryMode === "scheduled" && (
                      <label className="delivery-window__time">
                        <Clock3 size={14} />
                        <input
                          type="time"
                          value={scheduledTime}
                          onChange={(event) => setScheduledTime(event.target.value)}
                          aria-label="Hora de entrega"
                        />
                      </label>
                    )}
                </div>

                <div className="form-grid">
                  <label
                    id="checkout-name"
                    className={`form-field ${errors.name ? "has-error" : ""}`}
                  >
                    <span>Nombre completo</span>
                    <input
                      value={details.name}
                      onChange={(event) =>
                        setDetails((prev) => ({ ...prev, name: event.target.value }))
                      }
                      placeholder="Ej. Camila Restrepo"
                      autoComplete="name"
                    />
                    {errors.name && <small>{errors.name}</small>}
                  </label>
                  <label
                    id="checkout-phone"
                    className={`form-field ${errors.phone ? "has-error" : ""}`}
                  >
                    <span>
                      Teléfono <em>Obligatorio</em>
                    </span>
                    <input
                      value={details.phone}
                      onChange={(event) =>
                        setDetails((prev) => ({ ...prev, phone: event.target.value }))
                      }
                      placeholder="Ej. 312 456 7890"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                    />
                    {errors.phone ? (
                      <small>{errors.phone}</small>
                    ) : (
                      <small className="field-hint">
                        Lo usamos para llamarte si hay algún problema con la entrega.
                      </small>
                    )}
                  </label>

                  <ZipaquiraAddressPicker
                    id="checkout-address"
                    value={details.address}
                    onChange={handleAddressChange}
                    onInput={handleAddressInput}
                    error={errors.address}
                  />
                  <label
                    id="checkout-notes"
                    className={`form-field form-field--wide ${
                      errors.addressNotes ? "has-error" : ""
                    }`}
                  >
                    <span>
                      Indicaciones para el domiciliario{" "}
                      {requiresDeliveryInstructions(details.address) ? (
                        <em>Necesario</em>
                      ) : (
                        <em>Opcional</em>
                      )}
                    </span>
                    <textarea
                      value={details.addressNotes}
                      onChange={(event) =>
                        setDetails((prev) => ({ ...prev, addressNotes: event.target.value }))
                      }
                      placeholder="Torre, apartamento, punto de referencia..."
                      rows={3}
                    />
                    {errors.addressNotes && <small>{errors.addressNotes}</small>}
                  </label>
                </div>

                <div className="delivery-note">
                  <span className="delivery-note__icon">
                    <Bike size={19} />
                  </span>
                  <span>
                    <strong>
                      {deliveryMode === "scheduled"
                        ? `Entrega programada para ${scheduledTime}`
                        : "Entrega estimada: 35–45 min"}
                    </strong>
                    <small>
                      {deliveryMode === "scheduled"
                        ? "Coordinaremos tu pedido para esa franja."
                        : `Domicilio ${money(deliveryFee)} · Preparamos todo al momento.`}
                    </small>
                  </span>
                </div>

                <button
                  type="submit"
                  className={`btn btn--primary btn--lg btn--full checkout-continue ${
                    !availability.open ? "btn--delivery-wait" : ""
                  }`}
                  disabled={!availability.open}
                >
                  {availability.open ? (
                    <>
                      Continuar al pago
                      <ArrowRight size={18} />
                    </>
                  ) : (
                    <>
                      <Clock3 size={16} />
                      {deliveryWaitButtonLabel(availability)}
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="checkout-section">
                <span className="eyebrow eyebrow--small">Paso 2 de 2</span>
                <h1>Así quieres pagar</h1>
                <p className="checkout-section__lede">
                  Elige cómo pagarás cuando recibas tu pedido. No hacemos cobros ahora ni
                  abrimos pasarelas externas.
                </p>

                <div
                  className="payment-options"
                  role="radiogroup"
                  aria-label="Método de pago al recibir"
                >
                  {paymentMethodOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={payment === option.id}
                      className={`payment-option ${payment === option.id ? "is-active" : ""}`}
                      onClick={() => setPayment(option.id)}
                    >
                      <span className="payment-option__icon">{option.icon}</span>
                      <span>
                        <strong>{option.title}</strong>
                        <small>{option.detail}</small>
                      </span>
                      <span className="radio-mark">
                        <i />
                      </span>
                    </button>
                  ))}
                </div>

                <div className="payment-receipt-note">
                  <span className="payment-receipt-note__icon">
                    <Banknote size={20} />
                  </span>
                  <div>
                    <strong>Pago al recibir</strong>
                    <p>
                      No se hace ningún cobro ahora. El domiciliario o mesero confirmará
                      el pago con el método que elegiste al entregarte el pedido.
                    </p>
                  </div>
                </div>

                <label className="checkout-payment-notes">
                  <span>
                    Notas para tu pedido <em>Opcional</em>
                  </span>
                  <textarea
                    value={details.paymentNotes ?? ""}
                    onChange={(event) =>
                      setDetails((prev) => ({
                        ...prev,
                        paymentNotes: event.target.value,
                      }))
                    }
                    placeholder="Ej. pagaré con Nequi al recibir, dejar en portería..."
                    rows={2}
                    maxLength={240}
                  />
                </label>

                <div className="checkout-tip">
                  <div className="checkout-tip__head">
                    <span>
                      <strong>Propina para el equipo</strong>
                      <small>Opcional · Se suma al total</small>
                    </span>
                    <strong>
                      {tipAmount > 0
                        ? `${tipPercent}% · ${money(tipAmount)}`
                        : "Sin propina"}
                    </strong>
                  </div>
                  <div
                    className="checkout-tip__options"
                    role="group"
                    aria-label="Propina para el equipo"
                  >
                    {[0, 10, 15, 20].map((percent) => (
                      <button
                        key={percent}
                        type="button"
                        className={tipPercent === percent ? "is-active" : ""}
                        onClick={() => setTipPercent(percent)}
                        aria-pressed={tipPercent === percent}
                      >
                        {percent === 0 ? "Sin propina" : `${percent}%`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="checkout-address-review">
                  <div>
                    <MapPin size={16} />
                    <span>
                      <strong>{details.address}</strong>
                      <small>
                        {details.name} · {details.phone}
                      </small>
                    </span>
                  </div>
                  <button type="button" onClick={() => setStep(1)}>
                    Editar
                  </button>
                </div>

                <button
                  type="submit"
                  className="btn btn--primary btn--confirm btn--lg btn--full checkout-continue"
                  disabled={loading || !availability.open}
                >
                  {loading ? (
                    <>
                      <Loader2 size={18} className="spin" />
                      Confirmando...
                    </>
                  ) : (
                    <>
                      Confirmar pedido · {money(total)}
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>

                <div className="checkout-trust">
                  <span>
                    <Banknote size={13} /> Pago al recibir
                  </span>
                  <span>
                    <Clock3 size={13} /> Entrega estimada
                  </span>
                  <span>
                    <MessageCircle size={13} /> Validación por WhatsApp
                  </span>
                </div>
                <div className="checkout-payment-badges" aria-label="Medios de pago aceptados">
                  <span>PSE</span>
                  <span>Efectivo</span>
                </div>

                <p className="checkout-terms">
                  Al confirmar aceptas nuestras condiciones de servicio y política de
                  privacidad. Demo sin cobros reales.
                </p>
              </div>
            )}
          </div>

          <aside className={`checkout-summary ${summaryOpen ? "is-open" : ""}`}>
            <button
              type="button"
              className="checkout-summary__head"
              onClick={() => setSummaryOpen((value) => !value)}
              aria-expanded={summaryOpen}
            >
              <span>Resumen del pedido</span>
              <span>
                {lines.reduce((sum, line) => sum + line.quantity, 0)} ítems
                <ChevronDown size={14} className="checkout-summary__chevron" />
              </span>
            </button>
            <div className="checkout-summary__body">
            <div className="checkout-summary__lines">
              {lines.map((line) => (
                <div className="checkout-line" key={`${line.productId}-${line.notes}`}>
                  <span className="checkout-line__qty">{line.quantity}×</span>
                  <div>
                    <strong>{line.product.name}</strong>
                    <LineNotesEditor
                      notes={line.notes}
                      compact
                      onSave={(nextNotes) =>
                        setCartLineNotes(line.productId, line.notes, nextNotes)
                      }
                    />
                  </div>
                  <span>{money(line.product.price * line.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="checkout-summary__totals">
              <div>
                <span>Subtotal</span>
                <span>{money(subtotal)}</span>
              </div>
              <div>
                <span>Domicilio</span>
                <span>{money(deliveryFee)}</span>
              </div>
              {tipAmount > 0 && (
                <div>
                  <span>Propina ({tipPercent}%)</span>
                  <span>{money(tipAmount)}</span>
                </div>
              )}
              <div className="checkout-summary__total">
                <span>Total</span>
                <strong>
                  <AnimatedMoney value={total} />
                </strong>
              </div>
            </div>
            <div className="checkout-summary__eta">
              <Clock3 size={16} />
              <span>
                <small>Llegada estimada</small>
                <strong>35–45 minutos</strong>
              </span>
            </div>
            <div className="checkout-summary__help">
              <Phone size={14} />
              ¿Dudas? Escríbenos al {storeInfo.phone}
            </div>
            </div>
          </aside>
        </form>
      )}
    </Modal>
  );
}

export function OrderSuccess({
  order,
  onTrack,
  onHome,
  onCancelOrder,
}: {
  order: Order;
  onTrack: () => void;
  onHome: () => void;
  onCancelOrder: (restoreCart: boolean) => Promise<boolean>;
}) {
  const { state, storeInfo } = useApp();
  const { notify } = useToast();
  const liveOrder = state.orders.find((item) => item.id === order.id) ?? order;
  const branchContact = storeInfo
    ? { name: storeInfo.name, phone: storeInfo.phone }
    : undefined;
  const dineIn = liveOrder.serviceType === "dine_in";
  const confirmed = isWhatsappConfirmationVerified({
    confirmedAt: liveOrder.whatsappConfirmedAt,
    confirmedBy: liveOrder.whatsappConfirmedBy,
  });
  const [now, setNow] = useState(() => Date.now());
  const remaining = orderConfirmationRemainingMs(liveOrder, now);
  const expired = remaining === 0;
  const expiresAt = liveOrder.confirmationExpiresAt;
  const [openedWhatsApp, setOpenedWhatsApp] = useState(false);
  const [messageSent, setMessageSent] = useState(false);
  const [cancelIntent, setCancelIntent] = useState<"edit" | "cancel" | null>(
    null,
  );
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (confirmed || expiresAt === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [confirmed, expiresAt]);

  const markSent = () => {
    if (confirmed || messageSent) return;
    setMessageSent(true);
    notify("Mensaje enviado. El equipo validará tu pedido por WhatsApp.", "info");
  };

  const confirmCancel = async () => {
    if (!cancelIntent || cancelling) return;
    setCancelling(true);
    try {
      await onCancelOrder(cancelIntent === "edit");
    } finally {
      setCancelling(false);
      setCancelIntent(null);
    }
  };

  return (
    <div className="order-success">
      <Pinata className="order-success__pinata" size={64} />
      <div
        className={`order-success__burst ${confirmed ? "is-confirmed" : "is-pending"}`}
        aria-hidden="true"
      >
        <span className="order-success__check">
          {confirmed ? (
            <Check size={34} strokeWidth={2.5} />
          ) : (
            <ShieldCheck size={30} strokeWidth={2.2} />
          )}
        </span>
        {Array.from({ length: 10 }).map((_, index) => (
          <i key={index} className={`spark spark--${index + 1}`} />
        ))}
      </div>
      <span className={`eyebrow eyebrow--small ${confirmed ? "is-confirmed" : "is-pending"}`}>
        {confirmed ? "Pedido confirmado" : "Validación pendiente"}
      </span>
      <h1>
        {confirmed
          ? dineIn
            ? `¡Mesa ${liveOrder.tableNumber} está lista!`
            : "¡Ya está en la cocina!"
          : "¡Recibimos tu pedido!"}
      </h1>
      <p>
        Gracias, {liveOrder.customerName.split(" ")[0]}.{" "}
        {confirmed
          ? dineIn
            ? `Estamos preparando todo para servirte en la mesa ${liveOrder.tableNumber} (${liveOrder.tableZone}).`
            : "Estamos preparando todo al momento. Te avisaremos cuando tu pedido salga."
          : "Para validarlo y evitar fraudes, envía el resumen por WhatsApp. Nuestro equipo lo revisará antes de prepararlo."}
      </p>
      <div className="order-success__card">
        <div>
          <small>Número de pedido</small>
          <strong>{liveOrder.code}</strong>
        </div>
        <div>
          <small>{dineIn ? "Mesa" : "Llegada estimada"}</small>
          <strong>{dineIn ? `${liveOrder.tableNumber} · ${liveOrder.tableZone}` : "35–45 min"}</strong>
        </div>
        <div>
          <small>Total</small>
          <strong>
            <AnimatedMoney value={liveOrder.total} />
          </strong>
        </div>
      </div>
      <div className={`order-success__address ${dineIn ? "order-success__address--table" : ""}`}>
        {dineIn ? <UtensilsCrossed size={17} /> : <MapPin size={17} />}
        <span>
          <strong>{orderLocation(liveOrder)}</strong>
          <small>{dineIn ? "Servicio en mesa · Te lo llevamos recién hecho" : liveOrder.addressNotes || "Sin indicaciones adicionales"}</small>
        </span>
      </div>

      <div className={`order-success__verify ${confirmed ? "is-confirmed" : ""}`}>
        {expired && (
          <div className="order-success__expired" role="alert">
            <Clock3 size={15} />
            <span>
              <strong>El tiempo para confirmar expiró.</strong>
              <small>Vuelve a pedir para generar un pedido nuevo.</small>
            </span>
          </div>
        )}
        <a
          className={`order-success__whatsapp ${confirmed ? "is-confirmed" : ""} ${
            expired ? "is-expired" : ""
          }`}
          href={buildRestaurantOrderWhatsAppLink(liveOrder, branchContact)}
          target="_blank"
          rel="noreferrer"
          aria-disabled={expired}
          onClick={(event) => {
            if (expired) {
              event.preventDefault();
              return;
            }
            if (!confirmed) setOpenedWhatsApp(true);
          }}
        >
          <span className="order-success__whatsapp-icon">
            <MessageCircle size={19} />
          </span>
          <span className="order-success__whatsapp-copy">
            <strong>
              {confirmed
                ? "Pedido verificado por WhatsApp"
                : openedWhatsApp
                  ? "Paso 2 · envía el mensaje en WhatsApp"
                  : "Verifica tu pedido por WhatsApp"}
            </strong>
            <small>
              {confirmed
                ? "Nuestro equipo confirmó tu pedido. Puedes consultar tu pedido aquí o en la campana de notificaciones."
                : openedWhatsApp
                  ? "Envía el resumen prellenado en el chat y luego confirma aquí abajo."
                  : "Es obligatorio para validar tu pedido y evitar fraudes. Abre el chat y envía el resumen para que nuestro equipo lo revise."}
            </small>
            {!confirmed && remaining !== null && !expired && (
              <small className="order-success__whatsapp-timer">
                <Clock3 size={11} /> Tienes {formatCountdown(remaining)} para confirmar
              </small>
            )}
          </span>
          <span className="order-success__whatsapp-cta">
            {confirmed ? "Reenviar" : openedWhatsApp ? "Abrir de nuevo" : "Abrir WhatsApp"}
            <ArrowRight size={15} />
          </span>
        </a>
        {!confirmed && !expired && (
          <div className={`order-success__verify-step ${openedWhatsApp ? "is-ready" : ""}`}>
            {openedWhatsApp ? (
              <>
                <span>
                  <ShieldCheck size={15} />
                  ¿Ya enviaste el mensaje con el código <strong>{liveOrder.code}</strong>?
                </span>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={markSent}
                  disabled={messageSent}
                >
                  <Check size={15} />
                  {messageSent
                    ? "Mensaje enviado · esperando validación"
                    : "Ya envié mi mensaje"}
                </button>
              </>
            ) : (
              <span>
                <ShieldCheck size={15} />
                Abre WhatsApp y envía el mensaje. El equipo lo validará antes de prepararlo.
              </span>
            )}
          </div>
        )}
      </div>

      <div className="order-success__actions">
        {confirmed ? (
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={onTrack}
          >
            {dineIn ? "Ver estado en mesa" : "Seguir mi pedido"}
            <ArrowRight size={17} />
          </button>
        ) : (
          <span className="order-success__status-chip">
            <Clock3 size={13} />
            Seguimiento disponible cuando el equipo confirme
          </span>
        )}
        <button type="button" className="btn btn--ghost" onClick={onHome}>
          Volver al menú
        </button>
      </div>
      {!confirmed && (
        <div className="order-success__lifecycle">
          {cancelIntent ? (
            <div className="order-success__skip-box" role="alert">
              <span className="order-success__skip-copy">
                <ShieldCheck size={15} />
                <span>
                  <strong>
                    {cancelIntent === "edit"
                      ? "¿Volver al carrito?"
                      : "¿Cancelar este pedido?"}
                  </strong>
                  <small>
                    {cancelIntent === "edit"
                      ? "Se cancela el pedido pendiente y sus productos vuelven al carrito."
                      : "Se cancela el pedido pendiente y no llegará a cocina."}
                  </small>
                </span>
              </span>
              <div className="order-success__skip-actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => void confirmCancel()}
                  disabled={cancelling}
                >
                  {cancelling
                    ? "Cancelando…"
                    : cancelIntent === "edit"
                      ? "Sí, volver al carrito"
                      : "Sí, cancelar pedido"}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setCancelIntent(null)}
                  disabled={cancelling}
                >
                  No, seguir con el pedido
                </button>
              </div>
            </div>
          ) : (
            <div className="order-success__lifecycle-actions">
              <button
                type="button"
                className="link-button"
                onClick={() => setCancelIntent("edit")}
              >
                Volver y agregar más
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => setCancelIntent("cancel")}
              >
                Cancelar pedido
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TrackingPage({
  order,
  pendingOrder,
  onVerifyPending,
  onBack,
  onMenu,
  onOpenCart,
}: {
  order: Order | undefined;
  pendingOrder?: Order;
  onVerifyPending?: () => void;
  onBack: () => void;
  onMenu: () => void;
  onOpenCart: () => void;
}) {
  const { addReview, replaceCart, state, storeInfo } = useApp();
  const { notify } = useToast();
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSent, setReviewSent] = useState(false);
  const alreadyReviewed = Boolean(
    order && state.reviews.some((review) => review.orderId === order.id),
  );
  const sent = reviewSent || alreadyReviewed;

  if (!order && pendingOrder) {
    const expiresAt = pendingOrder.confirmationExpiresAt;
    const expired = expiresAt !== undefined && expiresAt <= Date.now();
    return (
      <main className="tracking-page tracking-page--empty">
        <div className="tracking-empty">
          <span className="tracking-empty__icon">
            <Clock3 size={36} />
          </span>
          <span className="eyebrow eyebrow--small">
            Pedido {pendingOrder.code}
          </span>
          <h1>Tu pedido está pendiente de validación</h1>
          <p>
            Lo recibimos, pero falta confirmar tu mensaje de WhatsApp. El equipo
            lo revisará antes de prepararlo.
          </p>
          {expiresAt !== undefined && (
            <p className="tracking-pending__expiry">
              <Clock3 size={14} />
              {expired
                ? "Este pedido expiró. Vuelve a pedir para generar uno nuevo."
                : `Se cancela automáticamente si no se confirma antes de ${formatClock(expiresAt)}.`}
            </p>
          )}
          <div className="tracking-pending__summary">
            <span>{money(pendingOrder.total)}</span>
            <span>{pendingOrder.address || "Domicilio sin dirección"}</span>
          </div>
          {!expired && onVerifyPending && (
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={onVerifyPending}
            >
              Verificar por WhatsApp
              <ArrowRight size={17} />
            </button>
          )}
          <button type="button" className="link-button" onClick={onBack}>
            Volver al inicio
          </button>
        </div>
      </main>
    );
  }

  if (!order) {
    return (
      <main className="tracking-page tracking-page--empty">
        <div className="tracking-empty">
          <span className="tracking-empty__icon">
            <ShoppingBag size={38} />
          </span>
          <span className="eyebrow eyebrow--small">Seguimiento</span>
          <h1>Aún no tienes un pedido activo</h1>
          <p>Cuando pidas, aquí podrás ver el estado de tus tacos minuto a minuto.</p>
          <button type="button" className="btn btn--primary btn--lg" onClick={onMenu}>
            Ver el menú
            <ArrowRight size={17} />
          </button>
          <button type="button" className="link-button" onClick={onBack}>
            Volver al inicio
          </button>
        </div>
      </main>
    );
  }

  const progress = statusProgress(order.status);
  const delivered = order.status === "delivered";
  const dineIn = order.serviceType === "dine_in";
  const hasCourier = !dineIn && Boolean(order.courier) && progress >= 2;
  const steps = dineIn ? CLIENT_DINE_IN_STEPS : CLIENT_STEPS;

  const stepTime = (index: number) => {
    if (!delivered) {
      const elapsed = Math.max(1, Date.now() - order.createdAt);
      return formatClock(order.createdAt + (elapsed * index) / Math.max(1, progress));
    }
    const elapsed = Math.max(1, order.updatedAt - order.createdAt);
    return formatClock(order.createdAt + (elapsed * index) / 4);
  };

  const headline = delivered
    ? dineIn
      ? "¡Buen provecho en tu mesa!"
      : "¡Buen provecho!"
    : order.status === "pending"
      ? "Recibimos tu pedido"
      : order.status === "preparing"
        ? "Tus tacos están en la cocina"
        : order.status === "ready"
          ? dineIn
            ? `Listo para servir en la mesa ${order.tableNumber}`
            : "Tu pedido está listo"
          : dineIn
            ? `Tu pedido va a la mesa ${order.tableNumber}`
            : "Tu pedido va en camino";

  const subtitle = delivered
    ? dineIn
      ? `Tu pedido fue servido en la ${orderLocation(order)}. Disfruta la fiesta mexicana.`
      : "Tu pedido llegó a su destino. Esperamos que lo disfrutes."
    : order.status === "pending"
      ? "Estamos confirmando los últimos detalles con la cocina."
      : order.status === "preparing"
        ? "Mariana y Beto ya están manos a la masa. Todo se prepara al momento."
        : order.status === "ready"
          ? dineIn
            ? `Tu mesero lleva la comanda a la ${orderLocation(order)}.`
            : "Está empacado y esperando a que nuestro domiciliario lo recoja."
          : dineIn
            ? `El mesero lleva tu pedido a la ${orderLocation(order)}.`
            : "Diego ya recogió tu pedido y se dirige a tu dirección.";

  return (
    <main className="tracking-page">
      <div className="tracking-page__inner">
        <button type="button" className="back-link" onClick={onBack}>
          <ArrowLeft size={15} />
          Volver al menú
        </button>

        <div className="tracking-head">
          <div>
            <span className="eyebrow eyebrow--small">Pedido {order.code}</span>
            <h1>{headline}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="tracking-head__eta">
            <span className={`tracking-head__pulse ${delivered ? "is-done" : ""}`} />
            <div>
              <small>{delivered ? (dineIn ? "Servido" : "Entregado") : dineIn ? "Servicio en mesa" : "Llegada estimada"}</small>
              <strong>{delivered ? formatClock(order.updatedAt) : dineIn ? orderLocation(order) : "35–45 min"}</strong>
            </div>
          </div>
        </div>

        <div className="tracking-grid">
          <div className="tracking-main">
            {!order.whatsappConfirmedAt && !delivered && (
              <WhatsAppVerifyCard order={order} />
            )}
            <TrackingStatusCard order={order} progress={progress} delivered={delivered} />

            {dineIn ? (
              <div className="courier-card courier-card--table">
                <div className="courier-card__head">
                  <span className="eyebrow eyebrow--small">Servicio en mesa</span>
                  <StatusBadge status={order.status} serviceType={order.serviceType} />
                </div>
                <div className="courier-card__body">
                  <span className="courier-avatar courier-avatar--table">
                    <UtensilsCrossed size={21} />
                  </span>
                  <div className="courier-card__copy">
                    <strong>Mesa {order.tableNumber} · {order.tableZone}</strong>
                    <small>
                      <Star size={12} fill="currentColor" /> Camila Beltrán · Mesera
                    </small>
                  </div>
                  <div className="courier-card__actions">
                    <a href={`tel:${storeInfo.phone.replace(/\D/g, "")}`} className="icon-button icon-button--soft" aria-label="Llamar al local">
                      <Phone size={16} />
                    </a>
                    <button
                      type="button"
                      className="icon-button icon-button--soft"
                      aria-label="Pedir algo más"
                      onClick={() => {
                        notify("Un mesero va hacia tu mesa", "info");
                      }}
                    >
                      <MessageCircle size={16} />
                    </button>
                  </div>
                </div>
                <p className="courier-card__waiting">
                  {delivered
                    ? "Pedido servido. Si quieres algo más, pídelo desde el menú y lo llevamos a tu mesa."
                    : `Estás en la ${orderLocation(order)}. El equipo de salón conoce tu número de mesa y llevará el pedido directamente allí.`}
                </p>
              </div>
            ) : (
              <div className="courier-card">
                <div className="courier-card__head">
                  <span className="eyebrow eyebrow--small">Tu domiciliario</span>
                  {hasCourier ? (
                    <StatusBadge status={order.status} />
                  ) : (
                    <span className="status-badge status-badge--amber">
                      <span className="status-badge__dot" />
                      Asignando
                    </span>
                  )}
                </div>
                {hasCourier ? (
                  <div className="courier-card__body">
                    <span className="courier-avatar">
                      <Bike size={21} />
                    </span>
                    <div className="courier-card__copy">
                      <strong>{order.courier}</strong>
                      <small>
                        <Star size={12} fill="currentColor" /> 4.9 · 420 entregas
                      </small>
                    </div>
                    <div className="courier-card__actions">
                      <a href={`tel:${order.phone}`} className="icon-button icon-button--soft" aria-label="Llamar">
                        <Phone size={16} />
                      </a>
                      <button
                        type="button"
                        className="icon-button icon-button--soft"
                        aria-label="Enviar mensaje"
                        onClick={() => notify("Mensaje enviado al domiciliario", "info")}
                      >
                        <MessageCircle size={16} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="courier-card__waiting">
                    Asignaremos a tu domiciliario cuando el pedido esté listo. Mientras tanto,
                    la cocina está trabajando.
                  </p>
                )}
              </div>
            )}

            {delivered && (
              <div className="rating-card">
                <div>
                  <span className="rating-card__icon">
                    <Star size={20} fill="currentColor" />
                  </span>
                  <h3>¿Cómo estuvo todo?</h3>
                  <p>Tu opinión nos ayuda a que el próximo taco sepa aún mejor.</p>
                </div>
                {sent ? (
                  <div className="rating-card__thanks">
                    <BadgeCheck size={20} /> ¡Gracias por tu calificación!
                  </div>
                ) : (
                  <>
                    <textarea
                      className="rating-card__comment"
                      value={reviewComment}
                      onChange={(event) => setReviewComment(event.target.value)}
                      placeholder="Cuéntanos qué te gustó de tu pedido (opcional)"
                      rows={3}
                      maxLength={280}
                      aria-label="Comentario de la reseña"
                    />
                    <div className="rating-card__actions">
                      <div className="rating-stars">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={(hoverRating || rating) >= value ? "is-active" : ""}
                            onClick={() => setRating(value)}
                            onMouseEnter={() => setHoverRating(value)}
                            onMouseLeave={() => setHoverRating(0)}
                            onFocus={() => setHoverRating(value)}
                            onBlur={() => setHoverRating(0)}
                            aria-label={`${value} estrellas`}
                            aria-pressed={rating === value}
                          >
                            <Star
                              size={23}
                              fill={(hoverRating || rating) >= value ? "currentColor" : "none"}
                            />
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn btn--primary"
                        disabled={!rating || reviewComment.trim().length < 4}
                        onClick={() => {
                          void addReview({
                            name: order.customerName,
                            rating,
                            comment: reviewComment.trim(),
                            verified: true,
                            orderId: order.id,
                          });
                          setReviewSent(true);
                          notify("¡Gracias por contarnos cómo estuvo!");
                        }}
                      >
                        Enviar reseña
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <aside className="tracking-side">
            <div className="timeline-card">
              <div className="timeline-card__head">
                <h2>Estado del pedido</h2>
                <span>{timeAgo(order.createdAt)}</span>
              </div>
              <div className="timeline">
                {steps.map((step, index) => {
                  const isDone = index < progress;
                  const isCurrent = index === progress;
                  return (
                    <div
                      key={step.key}
                      className={`timeline-step ${isDone ? "is-done" : ""} ${
                        isCurrent ? "is-current" : ""
                      } ${
                        delivered && index === steps.length - 1
                          ? "is-delivered"
                          : ""
                      }`}
                    >
                      <span className="timeline-step__marker">
                        {isDone || (delivered && index === steps.length - 1) ? (
                          <Check size={12} />
                        ) : (
                          <i />
                        )}
                      </span>
                      <div className="timeline-step__copy">
                        <div>
                          <strong>{step.title}</strong>
                          {(isDone || isCurrent) && (
                            <small>
                              {isCurrent && !delivered ? "Ahora" : stepTime(index)}
                            </small>
                          )}
                        </div>
                        <p>{step.detail}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              {!delivered && (
                <div className="timeline-card__support">
                  <span>
                    <MessageCircle size={15} />
                    ¿Algo no te cuadra?
                  </span>
                  <a href={`tel:${storeInfo.phone.replace(/\D/g, "")}`}>Habla con nosotros</a>
                </div>
              )}
            </div>

            <div className="order-summary-card">
              <div className="order-summary-card__head">
                <h2>Tu pedido</h2>
                <span>{order.items.reduce((sum, item) => sum + item.quantity, 0)} ítems</span>
              </div>
              <div className="order-summary-card__lines">
                {order.items.map((item) => (
                  <div key={`${item.productId}-${item.notes}`} className="order-summary-line">
                    <img src={item.image} alt="" />
                    <div>
                      <strong>
                        <span>{item.quantity}×</span> {item.name}
                      </strong>
                      {item.notes && <small>{item.notes}</small>}
                    </div>
                    <span>{money(item.price * item.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="order-summary-card__total">
                <div>
                  <span>{dineIn ? "Servicio en mesa" : "Domicilio"}</span>
                  <span>{dineIn ? "Incluido" : money(order.deliveryFee)}</span>
                </div>
                <div>
                  <span>Total</span>
                  <strong>{money(order.total)}</strong>
                </div>
              </div>
              <div className={`order-summary-card__address ${dineIn ? "order-summary-card__address--table" : ""}`}>
                {dineIn ? <UtensilsCrossed size={15} /> : <MapPin size={15} />}
                <span>
                  <strong>{orderLocation(order)}</strong>
                  <small>{order.addressNotes || (dineIn ? "Servicio en mesa · Local físico" : "Sin indicaciones")}</small>
                </span>
              </div>
              <button
                type="button"
                className="btn btn--outline btn--full"
                onClick={() => {
                  const repeatedItems = buildCartForRepeatOrder(
                    order.items,
                    state.products,
                  );
                  const skippedUnavailableItem = hasUnavailableRepeatOrderItems(
                    order.items,
                    state.products,
                  );
                  replaceCart(repeatedItems);
                  notify(
                    repeatedItems.length
                      ? skippedUnavailableItem
                        ? "Repetimos los productos disponibles; algunos ya no están en el menú."
                        : "Tu pedido anterior está de nuevo en el carrito."
                      : "Los productos de ese pedido ya no están disponibles.",
                    repeatedItems.length ? "info" : "error",
                  );
                  onOpenCart();
                }}
              >
                <Repeat2 size={16} />
                Repetir este pedido
              </button>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

function WhatsAppVerifyCard({ order }: { order: Order }) {
  const { storeInfo } = useApp();
  const { notify } = useToast();
  const [openedWhatsApp, setOpenedWhatsApp] = useState(false);
  const [messageSent, setMessageSent] = useState(false);
  const branchContact = storeInfo
    ? { name: storeInfo.name, phone: storeInfo.phone }
    : undefined;

  const markSent = () => {
    if (messageSent) return;
    setMessageSent(true);
    notify("Mensaje enviado. El equipo validará tu pedido por WhatsApp.", "info");
  };

  return (
    <div className="whatsapp-verify-card" role="region" aria-label="Verificación por WhatsApp">
      <span className="whatsapp-verify-card__icon">
        <ShieldCheck size={20} />
      </span>
      <div className="whatsapp-verify-card__copy">
        <strong>Verifica tu pedido por WhatsApp</strong>
        <p>
          Para evitar pedidos fraudulentos, envía el resumen con tu código{" "}
          <b>{order.code}</b>. Es casi obligatorio para que cocina lo prepare.
        </p>
        <div className="whatsapp-verify-card__actions">
          <a
            href={buildRestaurantOrderWhatsAppLink(order, branchContact)}
            target="_blank"
            rel="noreferrer"
            className="btn btn--primary btn--sm"
            onClick={() => setOpenedWhatsApp(true)}
          >
            <MessageCircle size={15} />
            {openedWhatsApp ? "Abrir WhatsApp de nuevo" : "Abrir WhatsApp"}
          </a>
          {openedWhatsApp && (
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={markSent}
              disabled={messageSent}
            >
              <Check size={15} />
              {messageSent
                ? "Mensaje enviado · esperando validación"
                : "Ya envié el mensaje"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TrackingStatusCard({
  order,
  progress,
  delivered,
}: {
  order: Order;
  progress: number;
  delivered: boolean;
}) {
  const { storeInfo } = useApp();
  const dineIn = order.serviceType === "dine_in";
  const percent = delivered ? 100 : Math.min(100, Math.round(((progress + 1) / 5) * 100));

  return (
    <div className={`tracking-status ${dineIn ? "tracking-status--table" : "tracking-status--delivery"} ${delivered ? "is-delivered" : ""}`}>
      <div className="tracking-status__top">
        <span className="tracking-status__icon">
          {dineIn ? <UtensilsCrossed size={22} /> : <Bike size={22} />}
        </span>
        <div className="tracking-status__copy">
          <span className="eyebrow eyebrow--small">
            {dineIn ? "Servicio en mesa" : "Entrega a domicilio"}
          </span>
          <h2>{orderLocation(order)}</h2>
          <p>
            {dineIn
              ? "Tu mesero conoce tu número de mesa y lleva la comanda directamente hasta allí."
              : order.addressNotes || "Llevamos tu pedido hasta la puerta de tu casa."}
          </p>
        </div>
        <span className={`tracking-status__pill ${delivered ? "is-done" : ""}`}>
          <span className={`live-dot ${delivered ? "is-done" : ""}`} />
          {delivered ? (dineIn ? "Servido" : "Entregado") : "En vivo"}
        </span>
      </div>

      <div className="tracking-status__bar" role="presentation">
        <span style={{ width: `${percent}%` }} />
      </div>

      <div className="tracking-status__grid">
        <div>
          <small>{dineIn ? "Mesa" : "Dirección"}</small>
          <strong>{dineIn ? `Mesa ${order.tableNumber}` : order.address}</strong>
          <span>{dineIn ? order.tableZone : shortCity(storeInfo?.city)}</span>
        </div>
        <div>
          <small>Estado actual</small>
          <strong>{statusLabelFor(order)}</strong>
          <span>{dineIn ? "Cocina y salón sincronizados" : "Recogida y entrega verificadas"}</span>
        </div>
        <div>
          <small>{delivered ? "Completado" : "Tiempo estimado"}</small>
          <strong>{delivered ? "¡Buen provecho!" : orderEta(order)}</strong>
          <span>{delivered ? formatClock(order.updatedAt) : "Actualización por estados"}</span>
        </div>
      </div>

      <div className="tracking-status__note">
        <ShieldCheck size={14} />
        Actualizamos el estado en cada paso. No usamos mapa ni seguimiento GPS.
      </div>
    </div>
  );
}

function ClientFooter({ onMenu, onTracking }: { onMenu: () => void; onTracking: () => void }) {
  const { storeInfo } = useApp();
  return (
    <footer className="client-footer">
      <div className="client-footer__inner">
        <div className="client-footer__brand">
          <Brand tone="dark" />
          <p>
            Taquería de barrio en {shortCity(storeInfo.city)}. Tacos artesanales, masa nixtamalizada y
            fuego de verdad; entregados directo en tu puerta.
          </p>
          <span className="client-footer__seal">
            <i />
            <i />
            <i />
            Hecho en México
            <Cactus size={22} className="client-footer__cactus" />
          </span>
          <div className="client-footer__social">
            <a href="https://instagram.com/domitacos" target="_blank" rel="noreferrer" aria-label="Instagram">
              <Instagram size={16} />
            </a>
            <a href={buildGeneralWhatsAppLink(undefined, storeInfo.phone)} target="_blank" rel="noreferrer" aria-label="WhatsApp">
              <MessageCircle size={16} />
            </a>
          </div>
        </div>
        <div className="client-footer__col">
          <span>Explorar</span>
          <button type="button" onClick={onMenu}>Menú completo</button>
          <button type="button" onClick={onMenu}>Los más pedidos</button>
          <button type="button" onClick={onTracking}>Seguir mi pedido</button>
        </div>
        <div className="client-footer__col">
          <span>Horario</span>
          {parseSchedule(storeInfo.hours).map((row) => (
            <p key={`${row.days}-${row.hours}`}>
              {row.days}
              <br />
              {row.hours}
            </p>
          ))}
        </div>
        <div className="client-footer__col">
          <span>Encuéntranos</span>
          <p>{storeInfo.address}<br />{storeInfo.city}</p>
          <a href={`tel:${storeInfo.phone.replace(/\D/g, "")}`}>{storeInfo.phone}</a>
          <a href="mailto:hola@domitacos.co">hola@domitacos.co</a>
        </div>
      </div>
      <div className="client-footer__bottom">
        <span>© 2026 DomiTacos. Hecho con fuego y maíz.</span>
        <span>
          Prototipo visual · <button type="button" onClick={onTracking}>Ver estado del pedido</button>
        </span>
      </div>
    </footer>
  );
}

function MobileNav({
  page,
  activeOrder,
  pendingOrder,
  onHome,
  onMenu,
  onTracking,
}: {
  page: ClientPage;
  activeOrder: Order | undefined;
  pendingOrder: Order | undefined;
  onHome: () => void;
  onMenu: () => void;
  onTracking: () => void;
}) {
  const pendingUnconfirmed = Boolean(
    pendingOrder &&
      !isWhatsappConfirmationVerified({
        confirmedAt: pendingOrder.whatsappConfirmedAt,
        confirmedBy: pendingOrder.whatsappConfirmedBy,
      }),
  );
  const pendingCount = orderItemCount(pendingOrder);
  return (
    <nav className="mobile-nav" aria-label="Navegación móvil">
      <button
        type="button"
        className={page === "home" ? "is-active" : ""}
        onClick={onHome}
      >
        <Home size={21} />
        <span>Inicio</span>
      </button>
      <button type="button" onClick={onMenu}>
        <UtensilsCrossed size={21} />
        <span>Menú</span>
      </button>
      <button
        type="button"
        className={page === "tracking" ? "is-active" : ""}
        onClick={onTracking}
      >
        <span className="mobile-nav__icon-wrap">
          <Bike size={21} />
          {pendingUnconfirmed ? (
            <b className="mobile-nav__badge" aria-hidden="true">
              {pendingCount > 0 ? pendingCount : "!"}
            </b>
          ) : (
            activeOrder &&
            activeOrder.status !== "delivered" && (
              <i className="mobile-nav__dot" />
            )
          )}
        </span>
        <span>Pedido</span>
      </button>
    </nav>
  );
}

function BranchNewsSection({ onOrder }: { onOrder: () => void }) {
  const { state, activeBranch, storeInfo } = useApp();
  const news = state.branchNews
    .filter(
      (item) => item.branchId === state.activeBranchId && item.isActive,
    )
    .sort((a, b) => b.publishedAt - a.publishedAt);

  if (!news.length) return null;

  return (
    <section className="branch-news" aria-label="Novedades de la sucursal">
      <div className="branch-news__head">
        <span className="eyebrow eyebrow--small">
          <span className="eyebrow__line" />
          Novedades de {activeBranch?.name ?? storeInfo?.name ?? "tu sucursal"}
        </span>
      </div>
      <div className="branch-news__grid">
        {news.map((item) => (
          <article className="branch-news-card" key={item.id}>
            {item.imageUrl && (
              <a
                className="branch-news-card__media"
                href={item.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Ver imagen completa"
              >
                <img
                  src={item.imageUrl}
                  alt={`Imagen de la novedad: ${item.title}`}
                  loading="lazy"
                  decoding="async"
                />
              </a>
            )}
            {item.badge && (
              <span className="branch-news-card__badge">
                <Megaphone size={12} />
                {item.badge}
              </span>
            )}
            <h3>{item.title}</h3>
            <p>{item.body}</p>
            {item.ctaLabel && (
              <button type="button" className="btn btn--outline btn--sm" onClick={onOrder}>
                {item.ctaLabel}
                <ArrowRight size={14} />
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function BranchSwitcherModal({
  open,
  required,
  branches,
  activeBranchId,
  activeBranch,
  storeInfo,
  cartCount,
  onChoose,
  onClose,
}: {
  open: boolean;
  required: boolean;
  branches: Branch[];
  activeBranchId: string;
  activeBranch: Branch | undefined;
  storeInfo: StoreInfo;
  cartCount: number;
  onChoose: (branchId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [confirmBranch, setConfirmBranch] = useState<Branch | null>(null);
  const [choosingId, setChoosingId] = useState<string | null>(null);
  const options = eligibleBranches(branches);

  useEffect(() => {
    if (!open) {
      setConfirmBranch(null);
      setChoosingId(null);
    }
  }, [open]);

  const selectBranch = async (branch: Branch) => {
    if (choosingId) return;
    if (branch.id === activeBranchId && !required) {
      onClose();
      return;
    }
    if (branch.id !== activeBranchId && cartCount > 0) {
      setConfirmBranch(branch);
      return;
    }
    setChoosingId(branch.id);
    try {
      await onChoose(branch.id);
      setConfirmBranch(null);
      onClose();
    } finally {
      setChoosingId(null);
    }
  };

  const confirmSwitch = async () => {
    if (!confirmBranch || choosingId) return;
    setChoosingId(confirmBranch.id);
    try {
      await onChoose(confirmBranch.id);
      setConfirmBranch(null);
      onClose();
    } finally {
      setChoosingId(null);
    }
  };

  const close = () => {
    if (required && !activeBranch) return;
    setConfirmBranch(null);
    onClose();
  };

  if (!options.length) return null;

  return (
    <Modal
      open={open}
      onClose={close}
      className="branch-switcher"
      label={required ? "Elegir sucursal" : "Cambiar sucursal"}
    >
      <div className="branch-switcher__head">
        <span className="branch-switcher__icon">
          <MapPin size={22} />
        </span>
        <div>
          <span className="eyebrow eyebrow--small">
            {required ? "Elige tu sucursal" : "Sucursal de pedido"}
          </span>
          <h2>
            {required
              ? "¿Desde qué sucursal quieres pedir?"
              : "Cambiar de sucursal"}
          </h2>
          <p>
            {required
              ? "Cada sucursal tiene su propio menú, disponibilidad y domicilio. Elige una para continuar."
              : `Estás pidiendo en ${activeBranch?.name ?? storeInfo.name}.`}
          </p>
        </div>
        {(!required || Boolean(activeBranch)) && (
          <button
            type="button"
            className="icon-button"
            onClick={close}
            aria-label="Cerrar selector de sucursal"
          >
            <X size={18} />
          </button>
        )}
      </div>

      <div className="branch-switcher__list">
        {options.map((branch) => {
          const isActive = branch.id === activeBranchId;
          return (
            <button
              key={branch.id}
              type="button"
              className={`branch-option ${isActive ? "is-active" : ""}`}
              onClick={() => void selectBranch(branch)}
              aria-pressed={isActive}
            >
              <span className="branch-option__radio" aria-hidden="true">
                {isActive && <Check size={13} />}
              </span>
              <span className="branch-option__body">
                <span className="branch-option__title">
                  <strong>{branch.name}</strong>
                  {branch.isNew && <em>Nueva</em>}
                  {isActive && <small>Seleccionada</small>}
                </span>
                <span className="branch-option__address">
                  <MapPin size={13} />
                  <span>
                    {branch.address}, {branch.city}
                  </span>
                </span>
                <span className="branch-option__meta">
                  <span>
                    <Bike size={13} /> Domicilio {money(branch.deliveryFee)}
                  </span>
                  {branch.phone && (
                    <span>
                      <Phone size={13} /> {branch.phone}
                    </span>
                  )}
                </span>
              </span>
              <span className="branch-option__cta">
                {isActive ? "Pedir aquí" : "Elegir"}
                <ChevronRight size={15} />
              </span>
            </button>
          );
        })}
      </div>

      {confirmBranch ? (
        <div className="branch-switcher__warning" role="alert">
          <span>
            <strong>Tu carrito se vaciará al cambiar a {confirmBranch.name}.</strong>
            <small>
              Tienes {cartCount} {cartCount === 1 ? "producto" : "productos"} en el
              pedido de {activeBranch?.name ?? storeInfo.name}. El menú y la
              disponibilidad son distintos en cada sucursal.
            </small>
          </span>
          <div className="branch-switcher__warning-actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setConfirmBranch(null)}
              disabled={Boolean(choosingId)}
            >
              Mantener sucursal
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => void confirmSwitch()}
              disabled={Boolean(choosingId)}
            >
              {choosingId ? "Cambiando…" : "Cambiar y vaciar carrito"}
            </button>
          </div>
        </div>
      ) : (
        required && (
          <p className="branch-switcher__hint">
            <MapPin size={14} />
            Ambas sucursales están en Zipaquirá. Puedes cambiar de sucursal
            después, pero si tienes productos en el carrito se vaciará.
          </p>
        )
      )}
    </Modal>
  );
}
