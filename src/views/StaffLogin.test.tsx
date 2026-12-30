// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/UI";
import { useApp } from "../store";
import StaffLogin from "./StaffLogin";

vi.mock("../store", () => ({
  useApp: vi.fn(),
}));

const mockedUseApp = vi.mocked(useApp);

const requestPasswordReset = vi.fn();
const completePasswordResetWithCode = vi.fn();

function renderLogin(overrides: Record<string, unknown> = {}) {
  mockedUseApp.mockReturnValue({
    authenticate: vi.fn(),
    signUpCustomer: vi.fn(),
    requestPasswordReset,
    completePasswordResetWithCode,
    signOutCustomer: vi.fn(),
    customerSession: null,
    setRole: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useApp>);
  return render(
    <ToastProvider>
      <StaffLogin overlay />
    </ToastProvider>,
  );
}

async function goToRecoveryCodeStep() {
  renderLogin();
  fireEvent.click(screen.getByRole("button", { name: "¿Olvidaste tu contraseña?" }));
  fireEvent.change(screen.getByPlaceholderText("tu correo"), {
    target: { value: "  camila@domitacos.co " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));
  await screen.findByText("Código de verificación");
}

describe("StaffLogin · recuperación de contraseña con código", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    requestPasswordReset.mockReset();
    completePasswordResetWithCode.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("solicita el código, valida la nueva contraseña y vuelve al inicio de sesión", async () => {
    requestPasswordReset.mockResolvedValue({ ok: true, recoveryFlow: "code" });
    completePasswordResetWithCode.mockResolvedValue({ ok: true });

    await goToRecoveryCodeStep();

    expect(requestPasswordReset).toHaveBeenCalledWith("camila@domitacos.co");
    expect(screen.getByRole("heading", { name: "Revisa tu correo" })).toBeTruthy();
    expect(screen.getByText(/Código enviado a/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar nueva contraseña" })).toBeTruthy();

    const codeInput = screen.getByPlaceholderText("000000");
    fireEvent.change(codeInput, { target: { value: "12-34-56-9" } });
    expect((codeInput as HTMLInputElement).value).toBe("123456");

    const passwordInputs = screen.getAllByPlaceholderText("Mínimo 6 caracteres");
    expect(passwordInputs).toHaveLength(1);
    fireEvent.change(passwordInputs[0], { target: { value: "nuevaClave1" } });
    fireEvent.change(screen.getByPlaceholderText("Repite la contraseña"), {
      target: { value: "otraClave" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nueva contraseña" }));
    expect(screen.getByText("Las contraseñas no coinciden.")).toBeTruthy();
    expect(completePasswordResetWithCode).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("Repite la contraseña"), {
      target: { value: "nuevaClave1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nueva contraseña" }));

    await waitFor(() =>
      expect(completePasswordResetWithCode).toHaveBeenCalledWith(
        "camila@domitacos.co",
        "123456",
        "nuevaClave1",
      ),
    );
    expect(await screen.findByText("Ingresa a tu cuenta")).toBeTruthy();
    expect(
      screen.getByText(/Contraseña actualizada. Ya puedes iniciar sesión/),
    ).toBeTruthy();
  });

  it("muestra un error claro si el código no es válido", async () => {
    requestPasswordReset.mockResolvedValue({ ok: true, recoveryFlow: "code" });
    completePasswordResetWithCode.mockResolvedValue({
      ok: false,
      error: "El código no es válido o ya venció. Pide uno nuevo.",
    });

    await goToRecoveryCodeStep();
    fireEvent.change(screen.getByPlaceholderText("000000"), {
      target: { value: "000000" },
    });
    fireEvent.change(screen.getByPlaceholderText("Mínimo 6 caracteres"), {
      target: { value: "nuevaClave1" },
    });
    fireEvent.change(screen.getByPlaceholderText("Repite la contraseña"), {
      target: { value: "nuevaClave1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nueva contraseña" }));

    expect(
      await screen.findByText("El código no es válido o ya venció. Pide uno nuevo."),
    ).toBeTruthy();
  });

  it("mantiene el flujo de enlace cuando EmailJS no está disponible", async () => {
    requestPasswordReset.mockResolvedValue({ ok: true, recoveryFlow: "link" });

    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: "¿Olvidaste tu contraseña?" }));
    fireEvent.change(screen.getByPlaceholderText("tu correo"), {
      target: { value: "camila@domitacos.co" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar código" }));

    expect(
      await screen.findByText(
        "Si el correo existe, recibirás un enlace para restablecer tu contraseña.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Código de verificación")).toBeNull();
  });
});
