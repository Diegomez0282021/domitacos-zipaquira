import { describe, expect, it } from "vitest";
import type { OrderStatus, Role, ServiceType } from "../types";
import { orderStatusTransitionAllowed } from "./orderStatusMachine";

const roles: Role[] = [
  "client",
  "admin",
  "kitchen",
  "mesero",
  "delivery",
  "superadmin",
];

const services: ServiceType[] = ["dine_in", "delivery"];

const statuses: OrderStatus[] = [
  "pending",
  "ready",
  "picked_up",
  "on_the_way",
  "delivered",
];

type AllowedTuple = [
  ServiceType,
  OrderStatus,
  OrderStatus,
  Role,
];

const allowedTuples: AllowedTuple[] = [
  // admin y superadmin: mesa
  ["dine_in", "pending", "ready", "admin"],
  ["dine_in", "ready", "pending", "admin"],
  ["dine_in", "ready", "delivered", "admin"],
  ["dine_in", "pending", "ready", "superadmin"],
  ["dine_in", "ready", "pending", "superadmin"],
  ["dine_in", "ready", "delivered", "superadmin"],
  // admin y superadmin: domicilio
  ["delivery", "pending", "ready", "admin"],
  ["delivery", "ready", "pending", "admin"],
  ["delivery", "ready", "picked_up", "admin"],
  ["delivery", "picked_up", "on_the_way", "admin"],
  ["delivery", "on_the_way", "delivered", "admin"],
  ["delivery", "pending", "ready", "superadmin"],
  ["delivery", "ready", "pending", "superadmin"],
  ["delivery", "ready", "picked_up", "superadmin"],
  ["delivery", "picked_up", "on_the_way", "superadmin"],
  ["delivery", "on_the_way", "delivered", "superadmin"],
  // cocina: ambos tipos de servicio, sin salir de pending/ready
  ["dine_in", "pending", "ready", "kitchen"],
  ["dine_in", "ready", "pending", "kitchen"],
  ["delivery", "pending", "ready", "kitchen"],
  ["delivery", "ready", "pending", "kitchen"],
  // mesero: solo mesa, incluido servir directo desde pending
  ["dine_in", "pending", "ready", "mesero"],
  ["dine_in", "ready", "pending", "mesero"],
  ["dine_in", "pending", "delivered", "mesero"],
  ["dine_in", "ready", "delivered", "mesero"],
  // domiciliario: solo domicilio y en orden
  ["delivery", "ready", "picked_up", "delivery"],
  ["delivery", "picked_up", "on_the_way", "delivery"],
  ["delivery", "on_the_way", "delivered", "delivery"],
];

describe("orderStatusTransitionAllowed", () => {
  it("mirrors the database transition matrix for every role, service and state pair", () => {
    const allowed = new Set(
      allowedTuples.map(([service, from, to, role]) =>
        [service, from, to, role].join("|"),
      ),
    );

    for (const role of roles) {
      for (const service of services) {
        for (const from of statuses) {
          for (const to of statuses) {
            const key = [service, from, to, role].join("|");
            expect(
              orderStatusTransitionAllowed(service, from, to, role),
              `${role}: ${service} ${from} -> ${to}`,
            ).toBe(allowed.has(key));
          }
        }
      }
    }
  });

  it("never allows a same-state transition for any role", () => {
    for (const role of roles) {
      for (const service of services) {
        for (const status of statuses) {
          expect(orderStatusTransitionAllowed(service, status, status, role)).toBe(
            false,
          );
        }
      }
    }
  });

  it("keeps delivered terminal for every role and service", () => {
    for (const role of roles) {
      for (const service of services) {
        for (const to of statuses) {
          if (to === "delivered") continue;
          expect(
            orderStatusTransitionAllowed(service, "delivered", to, role),
          ).toBe(false);
        }
      }
    }
  });

  it("blocks role/state jumps that would corrupt the order flow", () => {
    expect(
      orderStatusTransitionAllowed("delivery", "pending", "delivered", "admin"),
    ).toBe(false);
    expect(
      orderStatusTransitionAllowed("delivery", "ready", "delivered", "delivery"),
    ).toBe(false);
    expect(
      orderStatusTransitionAllowed("dine_in", "ready", "picked_up", "mesero"),
    ).toBe(false);
    expect(
      orderStatusTransitionAllowed("delivery", "ready", "delivered", "mesero"),
    ).toBe(false);
    expect(
      orderStatusTransitionAllowed("dine_in", "pending", "ready", "delivery"),
    ).toBe(false);
    expect(
      orderStatusTransitionAllowed("dine_in", "pending", "ready", "client"),
    ).toBe(false);
    expect(
      orderStatusTransitionAllowed("dine_in", "preparing", "ready", "kitchen"),
    ).toBe(false);
  });
});
