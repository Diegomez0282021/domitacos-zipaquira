import { useMemo, useState } from "react";
import {
  Bike,
  Check,
  ChevronRight,
  MapPin,
  Phone,
  Repeat2,
  X,
} from "lucide-react";
import { useApp } from "../store";
import { seedBranches } from "../data";
import { Modal, useToast } from "./UI";
import { money } from "../lib";
import type { Branch } from "../types";

export default function BranchSwitcher({
  tone = "light",
  className = "",
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  const {
    state,
    activeBranch,
    storeInfo,
    canSwitchBranch,
    switchBranch,
  } = useApp();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const branches = useMemo(() => {
    const list = state.branches.length ? state.branches : seedBranches;
    const active = list.filter((branch) => branch.isActive);
    return active.length ? active : list;
  }, [state.branches]);

  const branchName = activeBranch?.name ?? storeInfo.name;
  const branchLabel = branchName.replace(/^DomiTacos\s+/i, "");

  const choose = async (branch: Branch) => {
    if (busyId) return;
    if (branch.id === state.activeBranchId) {
      setOpen(false);
      return;
    }
    setBusyId(branch.id);
    try {
      await switchBranch(branch.id);
      notify(`Ahora operas en ${branch.name}`);
      setOpen(false);
    } finally {
      setBusyId(null);
    }
  };

  if (!canSwitchBranch) return null;

  return (
    <>
      <button
        type="button"
        className={`ops-branch ${tone === "dark" ? "ops-branch--dark" : ""} ${className}`.trim()}
        onClick={() => setOpen(true)}
        disabled={!canSwitchBranch}
        title="Cambiar de sucursal"
        aria-label={`Sucursal activa: ${branchName}. Cambiar sede`}
      >
        <MapPin size={15} />
        <span className="ops-branch__copy">
          <small>Sucursal</small>
          <strong>{branchLabel}</strong>
        </span>
        <Repeat2 size={14} className="ops-branch__switch" />
      </button>

      <Modal
        open={open}
        onClose={() => {
          if (!busyId) setOpen(false);
        }}
        className="branch-switcher"
        label="Cambiar sucursal"
      >
        <div className="branch-switcher__head">
          <span className="branch-switcher__icon">
            <MapPin size={22} />
          </span>
          <div>
            <span className="eyebrow eyebrow--small">Sucursal de trabajo</span>
            <h2>Cambiar de sucursal</h2>
            <p>
              Estás operando en {branchName}. Al cambiar se cargan los pedidos,
              el menú y el equipo de la otra sede.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => setOpen(false)}
            disabled={Boolean(busyId)}
            aria-label="Cerrar selector de sucursal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="branch-switcher__list">
          {branches.map((branch) => {
            const isActive = branch.id === state.activeBranchId;
            return (
              <button
                key={branch.id}
                type="button"
                className={`branch-option ${isActive ? "is-active" : ""}`}
                onClick={() => void choose(branch)}
                disabled={Boolean(busyId)}
                aria-pressed={isActive}
              >
                <span className="branch-option__radio" aria-hidden="true">
                  {isActive && <Check size={13} />}
                </span>
                <span className="branch-option__body">
                  <span className="branch-option__title">
                    <strong>{branch.name}</strong>
                    {branch.isNew && <em>Nueva</em>}
                    {isActive && <small>Activa</small>}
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
                  {busyId === branch.id
                    ? "Cambiando…"
                    : isActive
                      ? "Estás aquí"
                      : "Cambiar"}
                  <ChevronRight size={15} />
                </span>
              </button>
            );
          })}
        </div>
      </Modal>
    </>
  );
}
