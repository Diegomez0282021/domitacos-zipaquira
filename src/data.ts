import type {
  AppState,
  Branch,
  BranchNews,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  Review,
  StaffMember,
  TableZone,
} from "./types";

export const DELIVERY_FEE = 6000;
export const WAITER_NAME = "Camila Beltrán";
export const DEFAULT_BRANCH_ID = "zipaquira-centro";
export const NORTH_BRANCH_ID = "zipaquira-norte";

export const seedBranches: Branch[] = [
  {
    id: DEFAULT_BRANCH_ID,
    name: "DomiTacos Zipaquirá Centro",
    address: "Calle 4 # 6-12, Centro",
    city: "Zipaquirá, Cundinamarca",
    phone: "310 555 2214",
    hours: "12:00 p.m. – 10:00 p.m.",
    deliveryFee: DELIVERY_FEE,
    isActive: true,
    isNew: false,
    sortOrder: 1,
  },
  {
    id: NORTH_BRANCH_ID,
    name: "DomiTacos Zipaquirá Norte",
    address: "Carrera 9 # 12-40, Local 2",
    city: "Zipaquirá, Cundinamarca",
    phone: "310 555 2215",
    hours: "12:00 p.m. – 10:00 p.m.",
    deliveryFee: 7000,
    isActive: true,
    isNew: true,
    sortOrder: 2,
  },
];

export const seedBranchNews: BranchNews[] = [
  {
    id: "news-centro-1",
    branchId: DEFAULT_BRANCH_ID,
    title: "Tacos recién hechos en el Centro de Zipaquirá",
    body:
      "El trompo está encendido todos los días. Pide a domicilio o visítanos en Calle 4 # 6-12.",
    badge: "Sede Centro",
    ctaLabel: "Ver menú del Centro",
    isActive: true,
    publishedAt: Date.now() - 1000 * 60 * 60 * 48,
  },
  {
    id: "news-norte-1",
    branchId: NORTH_BRANCH_ID,
    title: "¡Ya abrimos en el norte de Zipaquirá!",
    body:
      "Nuestra segunda sede te espera en Carrera 9 # 12-40 con el mismo menú preparado al momento.",
    badge: "Nueva sede",
    ctaLabel: "Ver menú del Norte",
    isActive: true,
    publishedAt: Date.now() - 1000 * 60 * 60 * 24,
  },
];

export const seedReviews: Review[] = [
  {
    id: "review-1",
    name: "Mariana R.",
    rating: 5,
    comment:
      "Los tacos al pastor saben a comal de verdad. Pedí por WhatsApp y llegaron calientitos, bien empacados.",
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 12,
    verified: true,
  },
  {
    id: "review-2",
    name: "Andrés C.",
    rating: 5,
    comment:
      "La quesabirria es otro nivel. Me gustó que confirmaran el pedido por WhatsApp.",
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 8,
    verified: true,
  },
  {
    id: "review-3",
    name: "Laura G.",
    rating: 5,
    comment:
      "Pedido rápido y con ese toque casero que no encontrás en las apps grandes. Ya somos clientes fieles.",
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 3,
    verified: true,
  },
];

export const SUPPORT_EMAIL =
  import.meta.env.VITE_SUPPORT_EMAIL?.trim() || "soporte@domitacos.co";

export const STORE = {
  name: "DomiTacos Zipaquirá",
  address: "Calle 4 # 6-12, Centro",
  city: "Zipaquirá, Cundinamarca",
  phone: "310 555 2214",
  hours: "12:00 p.m. – 10:00 p.m.",
};

export interface TableSpot {
  number: number;
  zone: TableZone;
  seats: number;
}

export const TABLES: TableSpot[] = Array.from({ length: 12 }, (_, index) => ({
  number: index + 1,
  zone: index < 6 ? "Salón" : index < 10 ? "Terraza" : "Barra",
  seats: index < 6 ? 4 : index < 10 ? 6 : 2,
}));

export const tableZone = (number?: number): TableZone =>
  TABLES.find((table) => table.number === number)?.zone ?? "Salón";

export const seedStaff: StaffMember[] = [
  {
    id: "staff-valentina",
    name: "Valentina Ruiz",
    role: "Administradora",
    phone: "310 555 0182",
    shift: "10:00 a.m. – 8:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.9,
  },
  {
    id: "staff-beto",
    name: "Beto Domínguez",
    role: "Taquero",
    phone: "312 884 1190",
    shift: "12:00 p.m. – 8:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.9,
  },
  {
    id: "staff-mariana",
    name: "Mariana Ospina",
    role: "Cocina",
    phone: "320 447 8821",
    shift: "12:00 p.m. – 8:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.8,
  },
  {
    id: "staff-diego",
    name: "Diego Ramírez",
    role: "Domiciliario",
    phone: "311 206 7745",
    shift: "12:00 p.m. – 8:00 p.m.",
    status: "active",
    deliveries: 420,
    rating: 4.9,
  },
  {
    id: "staff-camila",
    name: "Camila Beltrán",
    role: "Mesero",
    phone: "317 880 4432",
    shift: "2:00 p.m. – 10:00 p.m.",
    status: "break",
    deliveries: 0,
    rating: 4.8,
  },
];

export const seedStaffNorth: StaffMember[] = [
  {
    id: "staff-paula",
    branchId: NORTH_BRANCH_ID,
    name: "Paula Mendoza",
    role: "Administradora",
    phone: "310 555 0192",
    shift: "10:00 a.m. – 8:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.9,
  },
  {
    id: "staff-oscar",
    branchId: NORTH_BRANCH_ID,
    name: "Óscar Cifuentes",
    role: "Taquero",
    phone: "312 884 2210",
    shift: "12:00 p.m. – 8:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.9,
  },
  {
    id: "staff-daniela",
    branchId: NORTH_BRANCH_ID,
    name: "Daniela Rincón",
    role: "Cocina",
    phone: "320 447 9134",
    shift: "12:00 p.m. – 8:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.8,
  },
  {
    id: "staff-julian",
    branchId: NORTH_BRANCH_ID,
    name: "Julián Castro",
    role: "Domiciliario",
    phone: "311 206 8856",
    shift: "12:00 p.m. – 8:00 p.m.",
    status: "active",
    deliveries: 180,
    rating: 4.8,
  },
  {
    id: "staff-sofia",
    branchId: NORTH_BRANCH_ID,
    name: "Sofía Pardo",
    role: "Mesero",
    phone: "317 880 5521",
    shift: "2:00 p.m. – 10:00 p.m.",
    status: "active",
    deliveries: 0,
    rating: 4.8,
  },
];

export const seedProducts: Product[] = [
  {
    id: "pastor",
    name: "Taco al Pastor",
    description:
      "Cerdo adobado al trompo, piña asada, cebolla, cilantro y salsa de chile de árbol.",
    price: 16900,
    category: "Tacos",
    image: "images/pexels-37331926.jpg",
    badge: "Más pedido",
    spicy: 1,
    available: true,
    popular: true,
    prepTime: "8 min",
  },
  {
    id: "quesabirria",
    name: "Quesabirria",
    description:
      "Birria de res cocida a fuego lento, queso oaxaca fundido y consomé para remojar.",
    price: 24900,
    category: "Especiales",
    image: "images/pexels-8448332.jpg",
    badge: "Favorito",
    spicy: 1,
    available: true,
    popular: true,
    prepTime: "12 min",
  },
  {
    id: "carnitas",
    name: "Taco de Carnitas",
    description:
      "Cerdo confitado en su grasa, piel crujiente, salsa verde tatemada y cebolla morada.",
    price: 15900,
    category: "Tacos",
    image: "images/pexels-5458335.jpg",
    spicy: 0,
    available: true,
    popular: true,
    prepTime: "7 min",
  },
  {
    id: "gobernador",
    name: "Taco Gobernador",
    description:
      "Camarón, queso gratinado, pico de gallo y crema de chipotle.",
    price: 19900,
    category: "Especiales",
    image: "images/pexels-30007063.jpg",
    spicy: 1,
    available: true,
    popular: true,
    prepTime: "10 min",
  },
  {
    id: "camaron",
    name: "Tacos de Camarón",
    description:
      "Camarón a la mantequilla, col morada y mayonesa de chile.",
    price: 23900,
    category: "Especiales",
    image: "images/pexels-10296432.jpg",
    badge: "Nuevo",
    spicy: 1,
    available: true,
    popular: false,
    prepTime: "11 min",
  },
  {
    id: "birria",
    name: "Taco de Birria",
    description:
      "Res desmenuzada, consomé concentrado, cilantro fresco y un toque de lima.",
    price: 21900,
    category: "Tacos",
    image: "images/pexels-14179985.jpg",
    spicy: 2,
    available: true,
    popular: true,
    prepTime: "9 min",
  },
  {
    id: "pollo",
    name: "Taco de Pollo al Carbón",
    description:
      "Pollo marinado en achiote, nopal asado, pico de gallo y salsa de aguacate.",
    price: 15900,
    category: "Tacos",
    image: "images/pexels-39545213.jpg",
    spicy: 0,
    available: true,
    popular: false,
    prepTime: "8 min",
  },
  {
    id: "nachos",
    name: "Nachos de la Casa",
    description:
      "Totopos maíz azul, queso cheddar fundido, frijol negro, jalapeños y crema.",
    price: 28900,
    category: "Para compartir",
    image: "images/nachos.jpg",
    spicy: 2,
    available: true,
    popular: true,
    prepTime: "10 min",
  },
  {
    id: "guacamole",
    name: "Guacamole & Totopos",
    description:
      "Aguacate Hass machacado al momento, limón, cilantro y totopos de maíz artesanal.",
    price: 18900,
    category: "Para compartir",
    image: "images/pexels-28525164.jpg",
    spicy: 0,
    available: true,
    popular: false,
    prepTime: "6 min",
  },
  {
    id: "horchata",
    name: "Horchata de la Casa",
    description:
      "Arroz, canela de Ceilán y leche condensada. Servida bien fría, sin lácteos opcional.",
    price: 8900,
    category: "Bebidas",
    image: "images/pexels-34566510.jpg",
    badge: "Hecha en casa",
    spicy: 0,
    available: true,
    popular: true,
    prepTime: "2 min",
  },
];

export const seedProductsNorth: Product[] = seedProducts.map((product) => ({
  ...product,
  branchId: NORTH_BRANCH_ID,
  available: product.id === "guacamole" ? false : product.available,
}));

export const seedReviewsNorth: Review[] = [
  {
    id: "review-norte-1",
    branchId: NORTH_BRANCH_ID,
    name: "Sofía M.",
    rating: 5,
    comment:
      "La sede del norte quedó hermosa y los tacos llegan calientes. Ya no tengo que cruzar toda Zipaquirá.",
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 5,
    verified: true,
  },
  {
    id: "review-norte-2",
    branchId: NORTH_BRANCH_ID,
    name: "Camilo T.",
    rating: 5,
    comment:
      "Pedí la quesabirria en la nueva sede y el consomé estaba espectacular. Atención muy rápida.",
    createdAt: Date.now() - 1000 * 60 * 60 * 24 * 2,
    verified: true,
  },
];

const imageById = Object.fromEntries(seedProducts.map((p) => [p.id, p.image]));
const nameById = Object.fromEntries(seedProducts.map((p) => [p.id, p]));
const priceById = Object.fromEntries(seedProducts.map((p) => [p.id, p.price]));

function item(productId: string, quantity: number, notes = ""): OrderItem {
  const product = nameById[productId] as Product;
  return {
    productId,
    name: product.name,
    price: product.price,
    quantity,
    notes,
    image: imageById[productId],
  };
}

interface OrderInput {
  branchId?: string;
  code: string;
  status: OrderStatus;
  minutesAgo: number;
  serviceType?: "delivery" | "dine_in";
  tableNumber?: number;
  tableZone?: TableZone;
  customerName: string;
  phone: string;
  address?: string;
  addressNotes?: string;
  paymentMethod?: PaymentMethod;
  items: OrderItem[];
  courier?: string;
  waiter?: string;
  releasedMinutesAgo?: number;
  paidMinutesAgo?: number;
}

function order(input: OrderInput): Order {
  const branchId = input.branchId ?? DEFAULT_BRANCH_ID;
  const createdAt = Date.now() - input.minutesAgo * 60_000;
  const subtotal = input.items.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const serviceType = input.serviceType ?? "delivery";
  const dineIn = serviceType === "dine_in";
  const table = dineIn ? (input.tableNumber ?? 1) : undefined;
  const zone = dineIn ? (input.tableZone ?? tableZone(table)) : undefined;
  const deliveryFee = dineIn
    ? 0
    : branchId === NORTH_BRANCH_ID
      ? 7000
      : DELIVERY_FEE;
  const paidAt =
    input.paidMinutesAgo !== undefined
      ? Date.now() - input.paidMinutesAgo * 60_000
      : !dineIn && input.status === "delivered"
        ? Date.now() - Math.max(0, input.minutesAgo - 8) * 60_000
        : undefined;
  return {
    id: `ord-${input.code}`,
    branchId,
    code: `DT-${input.code}`,
    createdAt,
    updatedAt: createdAt + Math.round(input.minutesAgo * 0.35) * 60_000,
    status: input.status,
    serviceType,
    tableNumber: table,
    tableZone: zone,
    customerName: input.customerName,
    phone: input.phone,
    address: dineIn ? `Mesa ${table} · ${zone}` : (input.address ?? ""),
    addressNotes: input.addressNotes ?? (dineIn ? "Servicio en mesa · Local físico" : ""),
    paymentMethod: input.paymentMethod ?? "cash",
    items: input.items,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
    etaMinutes: dineIn ? 22 : 38,
    courier: input.courier,
    waiter: input.waiter,
    tableReleasedAt:
      dineIn && input.releasedMinutesAgo !== undefined
        ? Date.now() - input.releasedMinutesAgo * 60_000
        : undefined,
    paidAt,
  };
}

export function createSeedOrders(): Order[] {
  return [
    order({
      code: "1050",
      status: "ready",
      minutesAgo: 11,
      serviceType: "dine_in",
      tableNumber: 9,
      tableZone: "Terraza",
      customerName: "Familia Rojas",
      phone: "315 660 2214",
      items: [
        item("pastor", 2, "Sin cilantro"),
        item("quesabirria", 2, "Consomé extra"),
        item("horchata", 3),
      ],
      waiter: WAITER_NAME,
      paidMinutesAgo: 6,
    }),
    order({
      code: "1049",
      status: "pending",
      minutesAgo: 3,
      serviceType: "dine_in",
      tableNumber: 7,
      tableZone: "Terraza",
      customerName: "Familia Cárdenas",
      phone: "316 442 9087",
      items: [
        item("pastor", 3, "Uno sin cebolla"),
        item("horchata", 2),
        item("guacamole", 1),
      ],
      waiter: WAITER_NAME,
    }),
    order({
      code: "1048",
      status: "pending",
      minutesAgo: 5,
      customerName: "Andrés Mejía",
      phone: "310 824 5510",
      address: "Calle 6 # 8-21, Apto 301",
      addressNotes: "Conjunto Los Nogales · Timbre 301",
      items: [item("pastor", 3, "Sin cebolla"), item("gobernador", 2), item("horchata", 1)],
    }),
    order({
      code: "1047",
      status: "pending",
      minutesAgo: 8,
      customerName: "Laura Cárdenas",
      phone: "320 445 0912",
      address: "Carrera 9 # 12-40, Casa 4",
      addressNotes: "Portón negro, entrar por el garaje",
      items: [item("carnitas", 2), item("birria", 1, "Salsa aparte"), item("guacamole", 1)],
    }),
    order({
      code: "1046",
      status: "pending",
      minutesAgo: 15,
      serviceType: "dine_in",
      tableNumber: 3,
      tableZone: "Salón",
      customerName: "Sofía Beltrán",
      phone: "301 763 8842",
      items: [item("camaron", 2), item("quesabirria", 2, "Consomé extra")],
      waiter: WAITER_NAME,
    }),
    order({
      code: "1045",
      status: "pending",
      minutesAgo: 20,
      customerName: "Valentina Gómez",
      phone: "315 229 7748",
      address: "Carrera 5 # 9-18, Apto 1104",
      addressNotes: "Edificio El Prado · Apartamento 1104",
      items: [item("camaron", 2), item("quesabirria", 2, "Consomé extra")],
    }),
    order({
      code: "1044",
      status: "ready",
      minutesAgo: 27,
      customerName: "Mateo Herrera",
      phone: "318 550 2231",
      address: "Calle 4 # 12-08, Apto 402",
      addressNotes: "Conjunto Los Cedros · Torre 2 · Dejar en recepción",
      items: [item("birria", 2), item("pollo", 1), item("guacamole", 1)],
    }),
    order({
      code: "1043",
      status: "on_the_way",
      minutesAgo: 38,
      customerName: "Camila Restrepo",
      phone: "312 456 7890",
      address: "Carrera 8 # 10-34, Apto 502",
      addressNotes: "Barrio El Prado · Torre B · Dejar en portería",
      items: [
        item("pastor", 2, "Uno sin cilantro"),
        item("quesabirria", 1),
        item("horchata", 2),
      ],
      courier: "Diego Ramírez",
    }),
    order({
      code: "1042",
      status: "picked_up",
      minutesAgo: 46,
      customerName: "Isabela Torres",
      phone: "311 889 4470",
      address: "Calle 11 # 6-45, Apto 204",
      paymentMethod: "cash",
      items: [item("gobernador", 2), item("camaron", 1), item("horchata", 1)],
      courier: "Diego Ramírez",
    }),
    order({
      code: "1041",
      status: "delivered",
      minutesAgo: 65,
      customerName: "Nicolás Vargas",
      phone: "305 660 0187",
      address: "Carrera 6 # 14-22, Apto 601",
      items: [item("pastor", 3), item("nachos", 1), item("horchata", 1)],
      courier: "Diego Ramírez",
    }),
    order({
      code: "1040",
      status: "delivered",
      minutesAgo: 92,
      customerName: "Mariana Lopera",
      phone: "316 224 9903",
      address: "Calle 15 # 10-38, Apto 903",
      paymentMethod: "cash",
      items: [item("carnitas", 2), item("quesabirria", 1), item("guacamole", 1)],
      courier: "Diego Ramírez",
    }),
    order({
      code: "1039",
      status: "delivered",
      minutesAgo: 110,
      serviceType: "dine_in",
      tableNumber: 5,
      tableZone: "Salón",
      customerName: "Tomás Ospina",
      phone: "300 551 8240",
      items: [item("pollo", 2), item("birria", 2), item("horchata", 2)],
      waiter: WAITER_NAME,
      releasedMinutesAgo: 60,
    }),
    order({
      code: "1038",
      status: "delivered",
      minutesAgo: 168,
      customerName: "Sara Montoya",
      phone: "319 403 8891",
      address: "Carrera 7 # 18-05, Apto 1201",
      items: [item("gobernador", 3), item("camaron", 1)],
      courier: "Diego Ramírez",
    }),
    order({
      code: "1037",
      status: "delivered",
      minutesAgo: 214,
      customerName: "Felipe Arango",
      phone: "313 770 2265",
      address: "Calle 8 # 11-20, Apto 301",
      paymentMethod: "cash",
      items: [item("pastor", 4), item("nachos", 1), item("horchata", 2)],
      courier: "Diego Ramírez",
    }),
  ];
}

export function createSeedOrdersNorth(): Order[] {
  return [
    order({
      branchId: NORTH_BRANCH_ID,
      code: "1104",
      status: "ready",
      minutesAgo: 7,
      serviceType: "dine_in",
      tableNumber: 4,
      tableZone: "Salón",
      customerName: "Familia Quintero",
      phone: "315 660 1120",
      items: [
        item("pastor", 2, "Sin cebolla"),
        item("quesabirria", 2, "Consomé extra"),
        item("horchata", 2),
      ],
      waiter: WAITER_NAME,
    }),
    order({
      branchId: NORTH_BRANCH_ID,
      code: "1103",
      status: "pending",
      minutesAgo: 11,
      customerName: "Daniela Moreno",
      phone: "310 774 9032",
      address: "Carrera 9 # 14-18, Apto 302",
      addressNotes: "Conjunto Norte · Torre 1",
      items: [item("birria", 2), item("gobernador", 1), item("horchata", 1)],
    }),
    order({
      branchId: NORTH_BRANCH_ID,
      code: "1102",
      status: "on_the_way",
      minutesAgo: 26,
      customerName: "Jorge Salazar",
      phone: "313 550 8871",
      address: "Calle 12 # 8-40, Casa 7",
      addressNotes: "Barrio El Prado Norte",
      items: [item("pastor", 3), item("nachos", 1), item("guacamole", 1)],
      courier: "Julián Castro",
    }),
    order({
      branchId: NORTH_BRANCH_ID,
      code: "1101",
      status: "delivered",
      minutesAgo: 58,
      customerName: "Paola Rincón",
      phone: "320 228 7741",
      address: "Carrera 11 # 9-22, Apto 601",
      items: [item("quesabirria", 2), item("carnitas", 2), item("horchata", 2)],
      courier: "Julián Castro",
    }),
  ];
}

export function createSeedProductsForBranch(branchId: string): Product[] {
  return branchId === NORTH_BRANCH_ID
    ? seedProductsNorth
    : seedProducts.map((product) => ({
        ...product,
        branchId: DEFAULT_BRANCH_ID,
      }));
}

export function createSeedStaffForBranch(branchId: string): StaffMember[] {
  return branchId === NORTH_BRANCH_ID
    ? seedStaffNorth
    : seedStaff.map((member) => ({ ...member, branchId: DEFAULT_BRANCH_ID }));
}

export function createSeedReviewsForBranch(branchId: string): Review[] {
  if (branchId === NORTH_BRANCH_ID) return seedReviewsNorth;
  return seedReviews.map((review) => ({
    ...review,
    branchId: DEFAULT_BRANCH_ID,
  }));
}

export function createSeedOrdersForBranch(branchId: string): Order[] {
  return branchId === NORTH_BRANCH_ID
    ? createSeedOrdersNorth()
    : createSeedOrders();
}

export function createInitialState(
  branchId: string = DEFAULT_BRANCH_ID,
): AppState {
  const activeBranchId =
    branchId === NORTH_BRANCH_ID ? NORTH_BRANCH_ID : DEFAULT_BRANCH_ID;
  return {
    products: createSeedProductsForBranch(activeBranchId),
    orders: createSeedOrdersForBranch(activeBranchId),
    cart: [],
    customer: {
      name: "Camila Restrepo",
      phone: "312 456 7890",
      serviceType: "delivery",
      tableNumber: 7,
      tableZone: "Terraza",
      address: "Carrera 8 # 10-34, Apto 502",
      addressNotes: "Barrio El Prado · Torre B · Dejar en portería",
    },
    activeOrderId: activeBranchId === DEFAULT_BRANCH_ID ? "ord-1043" : null,
    trackingRequested: false,
    role: "client",
    theme: "light",
    staff: createSeedStaffForBranch(activeBranchId),
    reviews: createSeedReviewsForBranch(activeBranchId),
    branches: seedBranches,
    branchNews: seedBranchNews,
    activeBranchId,
  };
}
