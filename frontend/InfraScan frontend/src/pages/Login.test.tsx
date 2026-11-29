import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Login } from "./Login.tsx";

describe("Login", () => {
  it("passes the entered credentials to the sign-in extension point", async () => {
    const user = userEvent.setup();
    const onSignIn = vi.fn();
    render(<Login onSignIn={onSignIn} />);

    await user.type(screen.getByLabelText("Email address"), "inspector@example.com");
    await user.type(screen.getByLabelText("Password"), "secret");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onSignIn).toHaveBeenCalledOnce();
    expect(onSignIn).toHaveBeenCalledWith("inspector@example.com", "secret");
  });

  it("exposes loading and error states accessibly", () => {
    const onSignIn = vi.fn();
    render(<Login onSignIn={onSignIn} loading error="Unable to sign in." />);

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to sign in.");
    expect(screen.getByRole("form")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Email address")).toBeDisabled();
    expect(screen.getByLabelText("Password")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
  });
});

describe("sign-up", () => {
  it("switches to account creation and submits through onSignUp", async () => {
    const onSignIn = vi.fn();
    const onSignUp = vi.fn();
    const user = userEvent.setup();
    render(<Login onSignIn={onSignIn} onSignUp={onSignUp} />);

    await user.click(screen.getByRole("button", { name: "Create an account" }));
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    await user.type(screen.getByLabelText("Email address"), "new@example.test");
    await user.type(screen.getByLabelText("Password"), "long enough");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(onSignUp).toHaveBeenCalledWith("new@example.test", "long enough");
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it("hides sign-up when it is not offered", () => {
    render(<Login onSignIn={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Create an account" })).not.toBeInTheDocument();
  });
});
