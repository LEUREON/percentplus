"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { CustomerAuthResponse } from "@bank-scanner/contracts/customer-auth";

import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import { SystemIcon } from "./system-icon";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type AuthMode = "login" | "register";

function errorMessage(error: unknown): string {
  if (error instanceof PublicApiError) {
    if (error.status === 401) return "Неверный email или пароль.";
    if (error.status === 409) return "Аккаунт с таким email уже существует.";
    if (error.status === 429) return "Слишком много попыток. Повторите позднее.";
  }
  return "Не удалось выполнить запрос. Проверьте данные и попробуйте снова.";
}

export function AuthPanel({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get("password") ?? "");

    if (mode === "register" && password !== String(data.get("passwordConfirm") ?? "")) {
      setError("Пароли не совпадают.");
      return;
    }

    setError(null);
    startTransition(async () => {
      try {
        await publicApiRequest<CustomerAuthResponse>(`/auth/${mode}`, {
          body: JSON.stringify({
            ...(mode === "register" ? { displayName: String(data.get("displayName") ?? "") } : {}),
            email: String(data.get("email") ?? ""),
            password
          }),
          method: "POST"
        });
        window.dispatchEvent(new Event("customer-auth-changed"));
        router.push(returnTo);
        router.refresh();
      } catch (requestError) {
        setError(errorMessage(requestError));
      }
    });
  }

  return (
    <div className="auth-card auth-access__form-panel">
      <div className="auth-card__switch ui-tabs" role="tablist" aria-label="Авторизация">
        <button
          aria-selected={mode === "login"}
          className={`ui-tab selection-control selection-control-tab${mode === "login" ? " is-active" : ""}`}
          data-selected={mode === "login" ? "true" : "false"}
          onClick={() => changeMode("login")}
          role="tab"
          type="button"
        >
          Вход
        </button>
        <button
          aria-selected={mode === "register"}
          className={`ui-tab selection-control selection-control-tab${mode === "register" ? " is-active" : ""}`}
          data-selected={mode === "register" ? "true" : "false"}
          onClick={() => changeMode("register")}
          role="tab"
          type="button"
        >
          Регистрация
        </button>
      </div>

      <div className="auth-card__heading">
        <h2>{mode === "login" ? "Войдите в Процент Плюс" : "Создайте аккаунт"}</h2>
        <p>
          {mode === "login"
            ? "Введите данные, которые использовали при регистрации."
            : "Сохраняйте продукты и следите за своими отзывами."}
        </p>
      </div>

      <form className="auth-form" onSubmit={submit}>
        <div className="auth-form__fields">
          {mode === "register" ? (
            <Input
              label="Как к вам обращаться"
              autoComplete="name"
              maxLength={80}
              minLength={2}
              name="displayName"
              required
            />
          ) : null}

          <Input
            label="Email"
            autoComplete="email"
            maxLength={254}
            name="email"
            required
            type="email"
          />

          <div className="auth-form__password-field">
            <Input
              label="Пароль"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              maxLength={128}
              minLength={6}
              name="password"
              required
              type="password"
            />
            {mode === "register" ? <small>Не менее 6 символов.</small> : null}
          </div>

          {mode === "register" ? (
            <>
              <Input
                label="Повторите пароль"
                autoComplete="new-password"
                maxLength={128}
                minLength={6}
                name="passwordConfirm"
                required
                type="password"
              />
              <label className="auth-form__agreement">
                <input name="agreement" required type="checkbox" />
                <span>Согласен с условиями сервиса и обработкой данных для создания аккаунта.</span>
              </label>
            </>
          ) : null}
        </div>

        {error === null ? null : (
          <p className="form-message form-message--error" role="alert">
            {error}
          </p>
        )}

        <Button disabled={isPending} type="submit" size="lg" className="auth-form__submit">
          {isPending ? "Подождите…" : mode === "login" ? "Войти" : "Зарегистрироваться"}
          <SystemIcon name="chevronRight" />
        </Button>
      </form>
    </div>
  );
}
