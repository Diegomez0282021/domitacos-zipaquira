import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Bike,
  Check,
  ChefHat,
  ChevronRight,
  Clock3,
<<<<<<< Updated upstream
  CreditCard,
  CupSoda,
=======
>>>>>>> Stashed changes
  Download,
  Flame,
  Home,
  Instagram,
  KeyRound,
  Landmark,
  Leaf,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  ReceiptText,
  Repeat2,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Users,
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
  useToast,
} from "../components/UI";
import type {
  CartLine,
  Category,
  CustomerDetails,
  Order,
  PaymentMethod,
  Product,
} from "../types";
import {
  CLIENT_DINE_IN_STEPS,
  CLIENT_STEPS,
  formatClock,
  money,
  orderEta,
  orderLocation,
  statusLabelFor,
  statusProgress,
  timeAgo,
} from "../lib";
import { DELIVERY_FEE, STORE, TABLES, tableZone } from "../data";
import { Avocado, PapelPicado, SalsaBowl } from "../components/Fiesta";

const categories: Array<"Todos" | Category> = [
  "Todos",
  "Tacos",
  "Especiales",
  "Para compartir",
  "Bebidas",
];

const categoryIcons: Record<(typeof categories)[number], ReactNode> = {
  Todos: <UtensilsCrossed size={14} />,
  Tacos: <Flame size={14} />,
  Especiales: <Sparkles size={14} />,
  "Para compartir": <Users size={14} />,
  Bebidas: <CupSoda size={14} />,
};

<<<<<<< Updated upstream
=======
const badgeLabel = (badge?: string) => {
  if (!badge) return "";
  const value = badge.toLowerCase();
  if (value.includes("favorito")) return "Favorito";
  if (value.includes("pedido")) return "Más pedido";
  if (value.includes("nuevo")) return "Nuevo";
  return badge;
};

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

>>>>>>> Stashed changes
type ClientPage = "home" | "tracking";

export default function ClientApp() {
  const { state, activeOrder, cartItems, addToCart } = useApp();
  const { notify } = useToast();
  const [page, setPage] = useState<ClientPage>("home");
  const [category, setCategory] = useState<(typeof categories)[number]>("Todos");
  const [query, setQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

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

  const goToSection = (id: string) => {
    if (page !== "home") {
      setPage("home");
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const openTracking = () => {
    setPage("tracking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const quickAdd = (product: Product) => {
    addToCart(product.id, 1);
    notify(`${product.name} agregado al pedido`);
    setCartOpen(true);
  };

  return (
    <div className="client-app">
      <ClientHeader
        cartCount={cartItems}
        activeOrder={activeOrder}
        onCart={() => setCartOpen(true)}
        onTracking={openTracking}
        onMenu={() => goToSection("menu")}
        onStory={() => goToSection("story")}
        onHome={() => {
          setPage("home");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
      {page === "home" && <PapelPicado />}

      {page === "home" ? (
        <main>
          <Hero
            onOrder={() => goToSection("menu")}
            onStory={() => goToSection("story")}
            onQuickAdd={() => {
              const pastor = state.products.find((product) => product.id === "pastor");
              if (pastor) quickAdd(pastor);
            }}
          />

          <FlavorStrip />

          {activeOrder && (
            <ActiveOrderBanner order={activeOrder} onTrack={openTracking} />
          )}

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
                    onAdd={() => quickAdd(product)}
                  />
                ))}
              </div>
            ) : (
              <div className="menu-empty">
                <Search size={24} />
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

          <StorySection
            onOrder={() => goToSection("menu")}
            onQuickAdd={() => {
              const quesabirria = state.products.find(
                (product) => product.id === "quesabirria",
              );
              if (quesabirria) quickAdd(quesabirria);
            }}
          />
        </main>
      ) : (
        <TrackingPage
          order={activeOrder}
          onBack={() => setPage("home")}
          onMenu={() => {
            setPage("home");
            window.setTimeout(() => goToSection("menu"), 80);
          }}
          onOpenCart={() => setCartOpen(true)}
        />
      )}

      <ClientFooter onMenu={() => goToSection("menu")} onTracking={openTracking} />

      <MobileNav
        page={page}
        cartCount={cartItems}
        activeOrder={activeOrder}
        onHome={() => {
          setPage("home");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onMenu={() => goToSection("menu")}
        onTracking={openTracking}
        onCart={() => setCartOpen(true)}
      />

      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAdd={(quantity, notes) => {
          if (!selectedProduct) return;
          addToCart(selectedProduct.id, quantity, notes);
          notify(`${selectedProduct.name} agregado al pedido`);
          setSelectedProduct(null);
          setCartOpen(true);
        }}
      />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        onCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
        onMenu={() => {
          setCartOpen(false);
          goToSection("menu");
        }}
      />

      <CheckoutFlow
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onTrack={() => {
          setCheckoutOpen(false);
          openTracking();
        }}
        onHome={() => {
          setCheckoutOpen(false);
          setPage("home");
        }}
      />
    </div>
  );
}

function ClientHeader({
  cartCount,
  activeOrder,
  onCart,
  onTracking,
  onMenu,
  onStory,
  onHome,
}: {
  cartCount: number;
  activeOrder: Order | undefined;
  onCart: () => void;
  onTracking: () => void;
  onMenu: () => void;
  onStory: () => void;
  onHome: () => void;
}) {
  const canInstall = !window.matchMedia("(display-mode: standalone)").matches;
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
            {activeOrder && activeOrder.status !== "delivered" && (
              <span className="live-dot" aria-label="Pedido activo" />
            )}
          </button>
        </nav>

        <div className="client-header__actions">
          <span className="location-chip">
            <MapPin size={15} />
            <span>
              <small>Estamos en</small>
              <strong>Zipaquirá</strong>
            </span>
          </span>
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
          <button type="button" className="cart-button" onClick={onCart}>
            <ShoppingBag size={18} />
            <span className="cart-button__label">Mi pedido</span>
            {cartCount > 0 && <span className="cart-button__count">{cartCount}</span>}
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
          <span className="flavor-card__prop flavor-card__prop--taco">
            <img src="icons/taco-app.svg" alt="" />
          </span>
          <div>
            <strong>Masa nixtamalizada</strong>
            <p>Tortillas suaves, hechas aquí cada mañana.</p>
          </div>
        </article>
        <article className="flavor-card">
          <span className="flavor-card__prop flavor-card__prop--avocado">
            <Avocado />
          </span>
          <div>
            <strong>Aguacate del día</strong>
            <p>Cremoso y fresco, sin atajos ni conservadores.</p>
          </div>
        </article>
        <article className="flavor-card">
          <span className="flavor-card__prop flavor-card__prop--salsa">
            <SalsaBowl />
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

function Hero({
  onOrder,
  onStory,
  onQuickAdd,
}: {
  onOrder: () => void;
  onStory: () => void;
  onQuickAdd: () => void;
}) {
  return (
    <section className="hero">
      <div className="hero__texture" />
      <div className="hero__inner">
        <div className="hero__copy">
          <div className="hero__eyebrow">
            <span className="hero__eyebrow-icon">
              <Flame size={13} />
            </span>
            Taquería mexicana · Zipaquirá
          </div>
          <h1>
            Tacos con <em>alma mexicana</em>, en tu mesa o en tu casa.
          </h1>
          <p className="hero__lede">
            Masa nixtamalizada, carne al carbón y salsas de la casa. Siéntate en el
            salón, pide en la terraza o recibe tus tacos calientitos en Zipaquirá.
          </p>
          <div className="hero__actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={onOrder}>
              Pedir ahora
              <ArrowRight size={18} />
            </button>
            <button type="button" className="btn btn--ghost btn--lg" onClick={onStory}>
              Conoce la cocina
              <ArrowUpRight size={17} />
            </button>
          </div>
          <div className="hero__proof">
            <div className="proof-avatars" aria-hidden="true">
              <span className="proof-avatar proof-avatar--1">MR</span>
              <span className="proof-avatar proof-avatar--2">JC</span>
              <span className="proof-avatar proof-avatar--3">AL</span>
            </div>
            <div className="proof-copy">
              <span className="stars">
                <Star size={13} fill="currentColor" />
                <Star size={13} fill="currentColor" />
                <Star size={13} fill="currentColor" />
                <Star size={13} fill="currentColor" />
                <Star size={13} fill="currentColor" />
              </span>
              <small>
                <strong>4.9</strong> · 1.200+ tacos felices
              </small>
            </div>
          </div>
          <div className="hero__meta">
            <div>
              <Clock3 size={17} />
              <span>
                <strong>15–25 min</strong>
                <small>Servicio en mesa</small>
              </span>
            </div>
            <div>
              <Bike size={17} />
              <span>
                <strong>$6.000</strong>
                <small>Domicilio Zipaquirá</small>
              </span>
            </div>
            <div>
              <UtensilsCrossed size={17} />
              <span>
                <strong>12 mesas</strong>
                <small>Salón, terraza y barra</small>
              </span>
            </div>
          </div>
        </div>

        <div className="hero__visual">
          <div className="hero__frame" />
          <div className="hero__photo">
            <img
              src="images/pexels-8448332.jpg"
              alt="Tacos de birria recién hechos con consomé"
            />
            <div className="hero__photo-shade" />
            <div className="hero__stamp" aria-hidden="true">
              <span className="hero__stamp-inner">
                <Flame size={20} />
                <small>HECHO AL</small>
                <strong>CARBÓN</strong>
              </span>
            </div>
            <div className="hero__photo-tag">
              <UtensilsCrossed size={15} />
              <span>
                <small>También en mesa</small>
                <strong>12 mesas · Zipaquirá</strong>
              </span>
            </div>
          </div>
          <div className="floating-card floating-card--rating">
            <span className="floating-card__icon">
              <Star size={16} fill="currentColor" />
            </span>
            <span>
              <strong>4.9 / 5</strong>
              <small>Lo mejor de la zona</small>
            </span>
          </div>
          <div className="floating-card floating-card--product">
            <img src="images/pexels-37331926.jpg" alt="" />
            <span className="floating-card__copy">
              <small>El más pedido</small>
              <strong>Taco al Pastor</strong>
              <em>$16.900</em>
            </span>
            <button
              type="button"
              className="floating-card__add"
              onClick={onQuickAdd}
              aria-label="Agregar Taco al Pastor al pedido"
            >
              <Plus size={17} />
            </button>
          </div>
        </div>
      </div>

      <div className="marquee" aria-hidden="true">
        <div className="marquee__track">
          {[0, 1].map((group) => (
            <div className="marquee__group" key={group}>
              <span>MASA ARTESANAL</span>
              <i>✦</i>
              <span>SALSA DE LA CASA</span>
              <i>✦</i>
              <span>CARNE AL CARBÓN</span>
              <i>✦</i>
              <span>ENTREGA CALIENTITA</span>
              <i>✦</i>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ActiveOrderBanner({ order, onTrack }: { order: Order; onTrack: () => void }) {
  const active = order.status !== "delivered";
  const dineIn = order.serviceType === "dine_in";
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
            {active ? "en curso" : "completado"}
          </small>
          <strong>
            {dineIn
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
            {active ? (dineIn ? "Servicio en mesa" : `Llega en ~${order.etaMinutes} min`) : "Ver detalle"}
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
  onAdd,
}: {
  product: Product;
  index: number;
  onOpen: () => void;
  onAdd: () => void;
}) {
  return (
    <article
      className={`product-card ${!product.available ? "is-unavailable" : ""} ${product.popular ? "product-card--highlight" : ""}`}
      data-category={product.category}
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
      onClick={product.available ? onOpen : undefined}
    >
      <div className="product-card__media">
        <img src={product.image} alt={product.name} />
        {product.badge && <span className="product-card__badge">{product.badge}</span>}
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
            className="product-card__add"
            onClick={(event) => {
              event.stopPropagation();
              onAdd();
            }}
            disabled={!product.available}
            aria-label={`Agregar ${product.name}`}
          >
            <Plus size={18} />
          </button>
        </div>
      </div>
    </article>
  );
}

function StorySection({
  onOrder,
  onQuickAdd,
}: {
  onOrder: () => void;
  onQuickAdd: () => void;
}) {
  return (
    <section className="story" id="story">
      <div className="story__frame">
        <div className="story__quote">
          <span className="eyebrow eyebrow--light">
            <span className="eyebrow__line" />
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
              <small>Cocina · DomiTacos</small>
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
            className="story__quick-add"
            onClick={onQuickAdd}
            aria-label="Agregar Quesabirria al pedido"
          >
            <Plus size={18} />
            <span>
              <small>Agrega a tu antojo</small>
              Quesabirria · $24.900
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

  useEffect(() => {
    if (product) {
      setQuantity(1);
      setNotes("");
    }
  }, [product]);

  if (!product) return null;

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
      <div className="product-modal__media">
        <img src={product.image} alt={product.name} />
        {product.badge && <span className="product-card__badge">{product.badge}</span>}
        <div className="product-modal__media-note">
          <Flame size={14} />
          Recién hecho para ti
        </div>
      </div>
      <div className="product-modal__body">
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
            <Leaf size={13} /> Masa artesanal
          </span>
          <span>
            <ChefHat size={13} /> Hecho al momento
          </span>
          <span>
            <UtensilsCrossed size={13} /> Mesa o domicilio
          </span>
          {product.spicy > 0 && (
            <span>
              <Flame size={13} /> Picante {product.spicy === 1 ? "suave" : product.spicy === 2 ? "medio" : "alto"}
            </span>
          )}
        </div>

        <label className="notes-field">
          <span>¿Alguna observación?</span>
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Ej. sin cebolla, salsa aparte, tortilla bien dorada..."
            rows={3}
          />
        </label>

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
            className="btn btn--primary btn--grow"
            onClick={() => onAdd(quantity, notes.trim())}
          >
            Agregar al pedido
            <span>{money(product.price * quantity)}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

function CartDrawer({
  open,
  onClose,
  onCheckout,
  onMenu,
}: {
  open: boolean;
  onClose: () => void;
  onCheckout: () => void;
  onMenu: () => void;
}) {
  const { state, setCartQuantity, removeCartLine, setServiceMode } = useApp();
  const lines = state.cart
    .map((line) => {
      const product = state.products.find((item) => item.id === line.productId);
      return product ? { ...line, product } : null;
    })
    .filter((line): line is CartLine & { product: Product } => line !== null);
  const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  const dineIn = state.customer.serviceType === "dine_in";
  const deliveryFee = dineIn || subtotal === 0 ? 0 : DELIVERY_FEE;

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

      <div className="cart-service" aria-label="Elige cómo quieres tu pedido">
        <button
          type="button"
          className={!dineIn ? "is-active" : ""}
          onClick={() => setServiceMode("delivery")}
        >
          <Bike size={16} />
          <span>
            <strong>A domicilio</strong>
            <small>35–45 min · {money(DELIVERY_FEE)}</small>
          </span>
        </button>
        <button
          type="button"
          className={dineIn ? "is-active" : ""}
          onClick={() => setServiceMode("dine_in")}
        >
          <UtensilsCrossed size={16} />
          <span>
            <strong>En el local</strong>
            <small>Te servimos en tu mesa</small>
          </span>
        </button>
      </div>

      {lines.length === 0 ? (
        <div className="cart-empty">
          <span className="cart-empty__icon">
            <TacoMark size={44} />
          </span>
          <h3>Tu carrito está vacío</h3>
          <p>Agrega unos tacos y te los llevamos calientitos.</p>
          <button type="button" className="btn btn--primary" onClick={onMenu}>
            Explorar el menú
            <ArrowRight size={16} />
          </button>
        </div>
      ) : (
        <>
          {dineIn ? (
            <div className="free-shipping free-shipping--table">
              <div className="free-shipping__top">
                <span>
                  <UtensilsCrossed size={14} />
                  Servicio en mesa sin costo
                </span>
                <small>Elige tu mesa al pagar</small>
              </div>
            </div>
          ) : (
            <div className="free-shipping free-shipping--fee">
              <div className="free-shipping__top">
                <span>
                  <Bike size={14} />
                  Domicilio Zipaquirá
                </span>
                <strong>{money(DELIVERY_FEE)}</strong>
              </div>
              <p className="free-shipping__hint">
                Costo fijo de domicilio · Se suma al total del pedido
              </p>
            </div>
          )}

          <div className="cart-lines">
            {lines.map((line) => (
              <div className="cart-line" key={`${line.productId}-${line.notes}`}>
                <img src={line.product.image} alt={line.product.name} />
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
                  {line.notes && (
                    <p className="cart-line__notes">
                      <MessageCircle size={11} /> {line.notes}
                    </p>
                  )}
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
          </div>

          <div className="cart-suggestion">
            <span className="cart-suggestion__icon">
              <Sparkles size={16} />
            </span>
            <span>
              <small>Completa el antojo</small>
              <strong>Agrega una horchata bien fría</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                const horchata = state.products.find((p) => p.id === "horchata");
                if (horchata) setCartQuantity("horchata", 1);
              }}
            >
              + $8.900
            </button>
          </div>

          <div className="cart-summary">
            <div>
              <span>Subtotal</span>
              <strong>{money(subtotal)}</strong>
            </div>
            <div>
              <span>{dineIn ? "Servicio en mesa" : "Domicilio"}</span>
              <strong>{dineIn ? "Incluido" : money(deliveryFee)}</strong>
            </div>
            <div className="cart-summary__total">
              <span>Total</span>
              <strong>{money(subtotal + deliveryFee)}</strong>
            </div>
            <p>
              <Clock3 size={13} />{" "}
              {dineIn ? "Listo en 15–25 min en tu mesa" : "Llega en 35–45 min"} · Pago al recibir
            </p>
            <button type="button" className="btn btn--primary btn--lg btn--full" onClick={onCheckout}>
              Ir a pagar
              <ArrowRight size={17} />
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

function TablePicker({
  value,
  occupied,
  onChange,
}: {
  value?: number;
  occupied: Array<number | undefined>;
  onChange: (number: number) => void;
}) {
  const zones = ["Salón", "Terraza", "Barra"] as const;
  return (
    <div className="table-picker">
      {zones.map((zone) => (
        <div className="table-picker__zone" key={zone}>
          <div className="table-picker__legend">
            <strong>{zone}</strong>
            <span>
              {TABLES.filter((table) => table.zone === zone).length} mesas
            </span>
          </div>
          <div className="table-picker__grid">
            {TABLES.filter((table) => table.zone === zone).map((table) => {
              const isOccupied = occupied.includes(table.number) && value !== table.number;
              return (
                <button
                  key={table.number}
                  type="button"
                  className={`table-chip ${value === table.number ? "is-active" : ""} ${isOccupied ? "is-occupied" : ""}`}
                  onClick={() => onChange(table.number)}
                  aria-pressed={value === table.number}
                >
                  <span className="table-chip__number">{table.number}</span>
                  <span className="table-chip__seats">
                    <Users size={10} /> {table.seats}
                  </span>
                  {isOccupied && <span className="table-chip__tag">Ocupada</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function CheckoutFlow({
  open,
  onClose,
  onTrack,
  onHome,
}: {
  open: boolean;
  onClose: () => void;
  onTrack: () => void;
  onHome: () => void;
}) {
  const { state, placeOrder, setServiceMode } = useApp();
  const { notify } = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [details, setDetails] = useState<CustomerDetails>(state.customer);
<<<<<<< Updated upstream
  const [payment, setPayment] = useState<PaymentMethod>("card");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [successOrder, setSuccessOrder] = useState<Order | null>(null);
  const [card, setCard] = useState({
    number: "4242 4242 4242 4242",
    expiry: "12/29",
    cvv: "123",
  });
=======
  const [payment, setPayment] = useState<PaymentMethod>("cash");
  const [tipPercent, setTipPercent] = useState(0);
  const [deliveryMode, setDeliveryMode] = useState<"asap" | "scheduled">("asap");
  const [scheduledTime, setScheduledTime] = useState("19:00");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [successOrder, setSuccessOrder] = useState<Order | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(() =>
    window.matchMedia("(min-width: 761px)").matches,
  );
  const successConfirmed = Boolean(
    successOrder &&
      state.orders.find((item) => item.id === successOrder.id)?.whatsappConfirmedAt,
  );
  const needsWhatsAppConfirmation = Boolean(successOrder && !successConfirmed);

  const requireWhatsAppConfirmation = (
    message = "Confirma tu pedido por WhatsApp para continuar",
  ) => {
    if (needsWhatsAppConfirmation) {
      notify(message, "info");
      return false;
    }
    return true;
  };

  const guardedClose = () => {
    if (requireWhatsAppConfirmation("Confirma tu pedido por WhatsApp para cerrar")) {
      onClose();
    }
  };

  const guardedHome = () => {
    if (requireWhatsAppConfirmation()) onHome();
  };

  const guardedTrack = () => {
    if (requireWhatsAppConfirmation()) onTrack();
  };
>>>>>>> Stashed changes

  useEffect(() => {
    if (open) {
      setStep(1);
      setDetails({ ...state.customer, paymentNotes: "" });
      setPayment("cash");
      setErrors({});
      setLoading(false);
      setSuccessOrder(null);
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
  const dineIn = details.serviceType === "dine_in";
  const deliveryFee = dineIn || subtotal === 0 ? 0 : DELIVERY_FEE;
  const total = subtotal + deliveryFee;

  const changeService = (serviceType: CustomerDetails["serviceType"]) => {
    setServiceMode(serviceType);
    setDetails((prev) => {
      const tableNumber = prev.tableNumber ?? 7;
      return {
        ...prev,
        serviceType,
        tableNumber,
        tableZone: tableZone(tableNumber),
      };
    });
  };

  const validateDetails = () => {
    const next: Record<string, string> = {};
    if (details.name.trim().length < 3) next.name = "Cuéntanos a nombre de quién va el pedido.";
    if (details.phone.replace(/\D/g, "").length < 7)
      next.phone = "Necesitamos un teléfono para avisarte.";
    if (dineIn) {
      if (!details.tableNumber) next.tableNumber = "Elige la mesa donde te van a servir.";
    } else if (details.address.trim().length < 8) {
      next.address = "Agrega una dirección completa para llegar sin problemas.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (step === 1) {
      if (validateDetails()) setStep(2);
      return;
    }
    setLoading(true);
    window.setTimeout(() => {
      const created = placeOrder(details, payment);
      setLoading(false);
      if (created) {
        setSuccessOrder(created);
        notify("¡Pedido confirmado! Ya está en cocina");
      } else {
        notify("Tu carrito está vacío", "error");
      }
    }, 850);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      position="full"
      className="checkout-modal"
      label="Cerrar checkout"
    >
      <div className="checkout-topbar">
        <Brand />
        <div className="checkout-steps">
          {!successOrder && (
            <>
              <span className={step === 1 ? "is-current" : "is-done"}>
                <i>{step > 1 ? <Check size={11} /> : "1"}</i>
                {dineIn ? "Mesa" : "Entrega"}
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
              Confirmado
            </span>
          )}
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar checkout">
          <X size={19} />
        </button>
      </div>

      {successOrder ? (
        <OrderSuccess order={successOrder} onTrack={onTrack} onHome={onHome} />
      ) : (
        <form className="checkout-body" onSubmit={handleSubmit}>
          <div className="checkout-main">
            <button type="button" className="back-link" onClick={step === 1 ? onClose : () => setStep(1)}>
              <ArrowLeft size={15} />
              {step === 1 ? "Volver al menú" : dineIn ? "Datos de la mesa" : "Datos de entrega"}
            </button>

            {step === 1 ? (
              <div className="checkout-section">
                <span className="eyebrow eyebrow--small">Paso 1 de 2</span>
                <h1>{dineIn ? "¿En qué mesa te atendemos?" : "¿A dónde llevamos el antojo?"}</h1>
                <p className="checkout-section__lede">
                  {dineIn
                    ? "Dinos tu mesa y a nombre de quién va el pedido. Nuestro equipo te lo lleva recién hecho al salón, la terraza o la barra."
                    : "Usaremos estos datos para coordinar tu entrega. Tú decides si quieres recibir el pedido en la puerta o en portería."}
                </p>

                <div className="service-choice" role="group" aria-label="Tipo de servicio">
                  <button
                    type="button"
                    className={`service-choice__card ${!dineIn ? "is-active" : ""}`}
                    onClick={() => changeService("delivery")}
                  >
                    <span className="service-choice__icon"><Bike size={21} /></span>
                    <span>
                      <strong>A domicilio</strong>
                      <small>35–45 min · {money(DELIVERY_FEE)}</small>
                    </span>
                    <span className="radio-mark"><i /></span>
                  </button>
                  <button
                    type="button"
                    className={`service-choice__card ${dineIn ? "is-active" : ""}`}
                    onClick={() => changeService("dine_in")}
                  >
                    <span className="service-choice__icon service-choice__icon--table"><UtensilsCrossed size={21} /></span>
                    <span>
                      <strong>En el local</strong>
                      <small>Servicio a la mesa · 15–25 min</small>
                    </span>
                    <span className="radio-mark"><i /></span>
                  </button>
                </div>

                <div className="form-grid">
                  <label className={`form-field ${errors.name ? "has-error" : ""}`}>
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
                  <label className={`form-field ${errors.phone ? "has-error" : ""}`}>
                    <span>Teléfono</span>
                    <input
                      value={details.phone}
                      onChange={(event) =>
                        setDetails((prev) => ({ ...prev, phone: event.target.value }))
                      }
                      placeholder="Ej. 312 456 7890"
                      inputMode="tel"
                      autoComplete="tel"
                    />
                    {errors.phone && <small>{errors.phone}</small>}
                  </label>

                  {dineIn ? (
                    <div className="form-field form-field--wide">
                      <span>Elige tu mesa</span>
                      <TablePicker
                        value={details.tableNumber}
                        occupied={state.orders
                          .filter((order) => order.serviceType === "dine_in" && order.status !== "delivered")
                          .map((order) => order.tableNumber)}
                        onChange={(number) =>
                          setDetails((prev) => ({
                            ...prev,
                            tableNumber: number,
                            tableZone: tableZone(number),
                          }))
                        }
                      />
                      {errors.tableNumber && <small className="field-error">{errors.tableNumber}</small>}
                    </div>
                  ) : (
                    <>
                      <label className={`form-field form-field--wide ${errors.address ? "has-error" : ""}`}>
                        <span>Dirección de entrega</span>
                        <div className="input-with-icon">
                          <MapPin size={16} />
                          <input
                            value={details.address}
                            onChange={(event) =>
                              setDetails((prev) => ({ ...prev, address: event.target.value }))
                            }
                            placeholder="Calle, número, apartamento"
                            autoComplete="street-address"
                          />
                        </div>
                        {errors.address && <small>{errors.address}</small>}
                      </label>
                      <label className="form-field form-field--wide">
                        <span>
                          Indicaciones para el domiciliario <em>Opcional</em>
                        </span>
                        <textarea
                          value={details.addressNotes}
                          onChange={(event) =>
                            setDetails((prev) => ({ ...prev, addressNotes: event.target.value }))
                          }
                          placeholder="Torre, apartamento, punto de referencia..."
                          rows={3}
                        />
                      </label>
                    </>
                  )}
                </div>

                {dineIn ? (
                  <div className="delivery-note delivery-note--table">
                    <span className="delivery-note__icon">
                      <UtensilsCrossed size={19} />
                    </span>
                    <span>
                      <strong>Te servimos en la mesa {details.tableNumber ?? 7} · {tableZone(details.tableNumber ?? 7)}</strong>
                      <small>Sin costo de domicilio. El taquero verá tu número de mesa en cocina.</small>
                    </span>
                  </div>
                ) : (
                  <div className="delivery-note">
                    <span className="delivery-note__icon">
                      <Bike size={19} />
                    </span>
                    <span>
                      <strong>Entrega estimada: 35–45 min</strong>
                      <small>Domicilio {money(DELIVERY_FEE)} · Preparamos todo al momento.</small>
                    </span>
                  </div>
                )}

                <button type="submit" className="btn btn--primary btn--lg btn--full checkout-continue">
                  Continuar al pago
                  <ArrowRight size={18} />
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

                <div className="checkout-address-review">
                  <div>
                    {dineIn ? <UtensilsCrossed size={16} /> : <MapPin size={16} />}
                    <span>
                      <strong>
                        {dineIn
                          ? `Mesa ${details.tableNumber ?? 7} · ${tableZone(details.tableNumber ?? 7)}`
                          : details.address}
                      </strong>
                      <small>
                        {details.name} · {details.phone}
                        {dineIn ? " · Servicio en mesa" : ""}
                      </small>
                    </span>
                  </div>
                  <button type="button" onClick={() => setStep(1)}>
                    Editar
                  </button>
                </div>

                <button
                  type="submit"
                  className="btn btn--primary btn--lg btn--full checkout-continue"
                  disabled={loading}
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
<<<<<<< Updated upstream
=======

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
                  <span>VISA</span>
                  <span>Mastercard</span>
                  <span>PSE</span>
                  <span>Efectivo</span>
                </div>

>>>>>>> Stashed changes
                <p className="checkout-terms">
                  Al confirmar aceptas nuestras condiciones de servicio y política de
                  privacidad. Demo sin cobros reales.
                </p>
              </div>
            )}
          </div>

          <aside className="checkout-summary">
            <div className="checkout-summary__head">
              <span>Resumen del pedido</span>
              <span>{lines.reduce((sum, line) => sum + line.quantity, 0)} ítems</span>
            </div>
            <div className="checkout-summary__lines">
              {lines.map((line) => (
                <div className="checkout-line" key={`${line.productId}-${line.notes}`}>
                  <span className="checkout-line__qty">{line.quantity}×</span>
                  <div>
                    <strong>{line.product.name}</strong>
                    {line.notes && <small>{line.notes}</small>}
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
                <span>{dineIn ? "Servicio en mesa" : "Domicilio"}</span>
                <span>{dineIn ? "Incluido" : money(deliveryFee)}</span>
              </div>
              <div className="checkout-summary__total">
                <span>Total</span>
                <strong>{money(total)}</strong>
              </div>
            </div>
            <div className={`checkout-summary__eta ${dineIn ? "checkout-summary__eta--table" : ""}`}>
              {dineIn ? <UtensilsCrossed size={16} /> : <Clock3 size={16} />}
              <span>
                <small>{dineIn ? "Te servimos en" : "Llegada estimada"}</small>
                <strong>
                  {dineIn
                    ? `Mesa ${details.tableNumber ?? 7} · ${tableZone(details.tableNumber ?? 7)}`
                    : "35–45 minutos"}
                </strong>
              </span>
            </div>
            <div className="checkout-summary__help">
              <Phone size={14} />
              ¿Dudas? Escríbenos al 300 123 4567
            </div>
          </aside>
        </form>
      )}
    </Modal>
  );
}

function OrderSuccess({
  order,
  onTrack,
  onHome,
}: {
  order: Order;
  onTrack: () => void;
  onHome: () => void;
}) {
  const dineIn = order.serviceType === "dine_in";
  return (
    <div className="order-success">
      <div className="order-success__burst" aria-hidden="true">
        <span className="order-success__check">
          <Check size={34} strokeWidth={2.5} />
        </span>
        {Array.from({ length: 10 }).map((_, index) => (
          <i key={index} className={`spark spark--${index + 1}`} />
        ))}
      </div>
      <span className="eyebrow eyebrow--small">Pedido confirmado</span>
      <h1>{dineIn ? `¡Mesa ${order.tableNumber} está lista!` : "¡Ya está en la cocina!"}</h1>
      <p>
        Gracias, {order.customerName.split(" ")[0]}.{" "}
        {dineIn
          ? `Estamos preparando todo para servirte en la mesa ${order.tableNumber} (${order.tableZone}).`
          : "Estamos preparando todo al momento. Te avisaremos cuando tu pedido salga."}
      </p>
      <div className="order-success__card">
        <div>
          <small>Número de pedido</small>
          <strong>{order.code}</strong>
        </div>
        <div>
          <small>{dineIn ? "Mesa" : "Llegada estimada"}</small>
          <strong>{dineIn ? `${order.tableNumber} · ${order.tableZone}` : "35–45 min"}</strong>
        </div>
        <div>
          <small>Total</small>
          <strong>{money(order.total)}</strong>
        </div>
      </div>
      <div className={`order-success__address ${dineIn ? "order-success__address--table" : ""}`}>
        {dineIn ? <UtensilsCrossed size={17} /> : <MapPin size={17} />}
        <span>
          <strong>{orderLocation(order)}</strong>
          <small>{dineIn ? "Servicio en mesa · Te lo llevamos recién hecho" : order.addressNotes || "Sin indicaciones adicionales"}</small>
        </span>
      </div>
      <div className="order-success__actions">
        <button type="button" className="btn btn--primary btn--lg" onClick={onTrack}>
          {dineIn ? "Ver estado en mesa" : "Seguir mi pedido"}
          <ArrowRight size={17} />
        </button>
        <button type="button" className="btn btn--ghost" onClick={onHome}>
          Volver al menú
        </button>
      </div>
      <span className="order-success__note">
        <ReceiptText size={14} /> Enviamos el resumen a tu teléfono {order.phone}
      </span>
    </div>
  );
}

function TrackingPage({
  order,
  onBack,
  onMenu,
  onOpenCart,
}: {
  order: Order | undefined;
  onBack: () => void;
  onMenu: () => void;
  onOpenCart: () => void;
}) {
  const { addToCart } = useApp();
  const { notify } = useToast();
  const [rating, setRating] = useState(0);
  const [reviewSent, setReviewSent] = useState(false);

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
                    <a href="tel:3001234567" className="icon-button icon-button--soft" aria-label="Llamar al local">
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
                {reviewSent ? (
                  <div className="rating-card__thanks">
                    <BadgeCheck size={20} /> ¡Gracias por tu calificación!
                  </div>
                ) : (
                  <div className="rating-card__actions">
                    <div className="rating-stars">
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={rating >= value ? "is-active" : ""}
                          onClick={() => setRating(value)}
                          aria-label={`${value} estrellas`}
                        >
                          <Star size={23} fill={rating >= value ? "currentColor" : "none"} />
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={!rating}
                      onClick={() => {
                        setReviewSent(true);
                        notify("¡Gracias por contarnos cómo estuvo!");
                      }}
                    >
                      Enviar
                    </button>
                  </div>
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
                      }`}
                    >
                      <span className="timeline-step__marker">
                        {isDone ? <Check size={12} /> : <i />}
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
                  <a href="tel:3001234567">Habla con nosotros</a>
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
                  order.items.forEach((item) => {
                    if (stateHasProduct(item.productId)) {
                      addToCart(item.productId, item.quantity, item.notes);
                    }
                  });
                  notify("Tu pedido anterior está de nuevo en el carrito");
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

  function stateHasProduct(id: string) {
    return Boolean(order?.items.find((item) => item.productId === id));
  }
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
          <span>{dineIn ? order.tableZone : STORE.city}</span>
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
  return (
    <footer className="client-footer">
      <div className="client-footer__inner">
        <div className="client-footer__brand">
          <Brand tone="dark" />
          <p>
            Tacos artesanales, masa nixtamalizada y fuego de verdad. Hechos en Zipaquirá,
            servidos en mesa o entregados en tu puerta.
          </p>
          <div className="client-footer__social">
            <a href="https://instagram.com/domitacos" target="_blank" rel="noreferrer" aria-label="Instagram">
              <Instagram size={16} />
            </a>
            <a href="https://wa.me/573001234567" aria-label="WhatsApp">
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
          <p>Lunes a jueves<br />12:00 p.m. – 10:00 p.m.</p>
          <p>Viernes a domingo<br />12:00 p.m. – 12:00 a.m.</p>
        </div>
        <div className="client-footer__col">
          <span>Encuéntranos</span>
          <p>Calle 4 # 6-12, Centro<br />Zipaquirá, Cundinamarca</p>
          <a href="tel:3001234567">300 123 4567</a>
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
  cartCount,
  activeOrder,
  onHome,
  onMenu,
  onTracking,
  onCart,
}: {
  page: ClientPage;
  cartCount: number;
  activeOrder: Order | undefined;
  onHome: () => void;
  onMenu: () => void;
  onTracking: () => void;
  onCart: () => void;
}) {
  const canInstall = !window.matchMedia("(display-mode: standalone)").matches;
  return (
    <nav className={`mobile-nav ${canInstall ? "has-install" : ""}`} aria-label="Navegación móvil">
      <button
        type="button"
        className={page === "home" ? "is-active" : ""}
        onClick={onHome}
      >
        <Home size={20} />
        <span>Inicio</span>
      </button>
      <button type="button" onClick={onMenu}>
        <UtensilsCrossed size={20} />
        <span>Menú</span>
      </button>
      <button
        type="button"
        className={page === "tracking" ? "is-active" : ""}
        onClick={onTracking}
      >
        <span className="mobile-nav__icon-wrap">
          <Bike size={20} />
          {activeOrder && activeOrder.status !== "delivered" && <i className="mobile-nav__dot" />}
        </span>
        <span>Pedido</span>
      </button>
      {canInstall && (
        <button
          type="button"
          className="mobile-nav__install"
          onClick={() => window.dispatchEvent(new Event("domitacos:install"))}
          aria-label="Instalar DomiTacos como aplicación"
        >
          <Download size={20} />
          <span>Instalar</span>
        </button>
      )}
      <button type="button" onClick={onCart} className="mobile-nav__cart">
        <span className="mobile-nav__icon-wrap">
          <ShoppingBag size={20} />
          {cartCount > 0 && <b>{cartCount}</b>}
        </span>
        <span>Carrito</span>
      </button>
    </nav>
  );
}
