"use client";

import Image from "next/image";
import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import type { CustomerMeResponse, CustomerUser } from "@bank-scanner/contracts/customer-auth";

import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import { useCatalogFavorites } from "./catalog-favorites";
import { FavoriteButton } from "./favorite-button";
import { SystemIcon } from "./system-icon";
import { Button } from "./ui/button";

type AccountState = "anonymous" | "error" | "loading" | "ready";
type AccountTab = "favorites" | "profile" | "security";
type PendingAction = "avatar" | "logout" | "password" | "profile" | null;

interface Feedback {
  text: string;
  tone: "error" | "success";
}

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toLocaleUpperCase("ru-RU"))
      .join("") || "Б"
  );
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 32_768) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 32_768)));
  }
  return window.btoa(parts.join(""));
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof PublicApiError ? error.message : fallback;
}

export function AccountPanel({ initialTab = "profile" }: { initialTab?: AccountTab }) {
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<AccountState>("loading");
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [activeTab, setActiveTab] = useState<AccountTab>(initialTab);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const { favorites } = useCatalogFavorites();

  useEffect(() => {
    let active = true;
    void publicApiRequest<CustomerMeResponse>("/auth/me")
      .then((response) => {
        if (!active) return;
        setUser(response.user);
        setDisplayName(response.user.displayName);
        setEmail(response.user.email);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof PublicApiError && error.status === 401) {
          setState("anonymous");
          return;
        }
        setState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  function updateUser(nextUser: CustomerUser) {
    setUser(nextUser);
    setDisplayName(nextUser.displayName);
    setEmail(nextUser.email);
    window.dispatchEvent(new Event("customer-auth-changed"));
  }

  function selectTab(tab: AccountTab) {
    setActiveTab(tab);
    setFeedback(null);
    const url = new URL(window.location.href);
    if (tab === "profile") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }

  async function logout() {
    setPendingAction("logout");
    await publicApiRequest<void>("/auth/logout", { method: "POST" }, true).catch(() => undefined);
    setUser(null);
    setState("anonymous");
    setPendingAction(null);
    window.dispatchEvent(new Event("customer-auth-changed"));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingAction("profile");
    setFeedback(null);
    try {
      const nextUser = await publicApiRequest<CustomerUser>(
        "/auth/profile",
        {
          body: JSON.stringify({ displayName, email }),
          method: "PATCH"
        },
        true
      );
      updateUser(nextUser);
      setFeedback({ text: "Данные профиля сохранены.", tone: "success" });
    } catch (error) {
      setFeedback({ text: errorMessage(error, "Не удалось сохранить профиль."), tone: "error" });
    } finally {
      setPendingAction(null);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    if (newPassword !== passwordConfirmation) {
      setFeedback({ text: "Новые пароли не совпадают.", tone: "error" });
      return;
    }
    setPendingAction("password");
    try {
      await publicApiRequest<void>(
        "/auth/password",
        {
          body: JSON.stringify({ currentPassword, newPassword }),
          method: "POST"
        },
        true
      );
      setCurrentPassword("");
      setNewPassword("");
      setPasswordConfirmation("");
      setFeedback({
        text: "Пароль изменён. Остальные активные сессии завершены.",
        tone: "success"
      });
    } catch (error) {
      setFeedback({ text: errorMessage(error, "Не удалось изменить пароль."), tone: "error" });
    } finally {
      setPendingAction(null);
    }
  }

  async function uploadAvatar(file: File | undefined) {
    if (file === undefined) return;
    setFeedback(null);
    if (file.type !== "image/png" && file.type !== "image/webp") {
      setFeedback({ text: "Выберите изображение PNG или WebP.", tone: "error" });
      return;
    }
    if (file.size > 524_288) {
      setFeedback({ text: "Размер файла не должен превышать 512 КБ.", tone: "error" });
      return;
    }

    setPendingAction("avatar");
    try {
      const bitmap = await createImageBitmap(file);
      const { height, width } = bitmap;
      bitmap.close();
      if (width < 128 || width > 2048 || height < 128 || height > 2048) {
        setFeedback({ text: "Стороны изображения должны быть от 128 до 2048 px.", tone: "error" });
        return;
      }
      const nextUser = await publicApiRequest<CustomerUser>(
        "/auth/avatar",
        {
          body: JSON.stringify({
            dataBase64: toBase64(await file.arrayBuffer()),
            fileName: file.name,
            mimeType: file.type
          }),
          method: "POST"
        },
        true
      );
      updateUser(nextUser);
      setFeedback({ text: "Фотография профиля обновлена.", tone: "success" });
    } catch (error) {
      setFeedback({ text: errorMessage(error, "Не удалось загрузить фотографию."), tone: "error" });
    } finally {
      setPendingAction(null);
      if (avatarInputRef.current !== null) avatarInputRef.current.value = "";
    }
  }

  async function deleteAvatar() {
    setPendingAction("avatar");
    setFeedback(null);
    try {
      const nextUser = await publicApiRequest<CustomerUser>(
        "/auth/avatar",
        { method: "DELETE" },
        true
      );
      updateUser(nextUser);
      setFeedback({ text: "Фотография профиля удалена.", tone: "success" });
    } catch (error) {
      setFeedback({ text: errorMessage(error, "Не удалось удалить фотографию."), tone: "error" });
    } finally {
      setPendingAction(null);
    }
  }

  if (state === "loading") {
    return (
      <div className="account-state" role="status">
        <span className="account-state__loader" />
        Загружаем личный кабинет…
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="account-state">
        <strong>Не удалось загрузить кабинет</strong>
        <p>Обновите страницу или попробуйте ещё раз чуть позже.</p>
        <Button onClick={() => window.location.reload()} type="button">
          Обновить страницу
        </Button>
      </div>
    );
  }

  if (state === "anonymous" || user === null) {
    return (
      <div className="account-state account-state--anonymous">
        <span aria-hidden="true" className="account-state__icon">
          <SystemIcon name="user" size="lg" />
        </span>
        <strong>Войдите в личный кабинет</strong>
        <p>Сохраняйте предложения, управляйте профилем и настройками безопасности.</p>
        <Button href="/auth?returnTo=/account">Войти или зарегистрироваться</Button>
      </div>
    );
  }

  return (
    <div className="account-workspace">
      <aside className="account-profile-summary">
        <div className="account-avatar">
          {user.avatarUrl === null ? (
            <span aria-hidden="true">{initials(user.displayName)}</span>
          ) : (
            <Image alt="Фотография профиля" fill priority sizes="144px" src={user.avatarUrl} />
          )}
        </div>
        <div className="account-profile-summary__identity">
          <strong>{user.displayName}</strong>
          <span>{user.email}</span>
        </div>
        <input
          accept="image/png,image/webp"
          className="account-avatar-input"
          onChange={(event) => void uploadAvatar(event.target.files?.[0])}
          ref={avatarInputRef}
          type="file"
        />
        <Button
          className="account-avatar-action"
          disabled={pendingAction !== null}
          onClick={() => avatarInputRef.current?.click()}
          type="button"
          variant="outline"
        >
          <SystemIcon name="user" size="xs" />
          {pendingAction === "avatar" ? "Загружаем…" : "Сменить фото"}
        </Button>
        {user.avatarUrl === null ? null : (
          <button
            className="account-avatar-remove"
            disabled={pendingAction !== null}
            onClick={() => void deleteAvatar()}
            type="button"
          >
            Удалить фото
          </button>
        )}
        <small className="account-avatar-hint">PNG или WebP · до 512 КБ · лучше 512×512 px</small>
        <button
          className="account-logout"
          disabled={pendingAction !== null}
          onClick={() => void logout()}
          type="button"
        >
          <SystemIcon name="arrowLeft" size="xs" />
          {pendingAction === "logout" ? "Выходим…" : "Выйти из аккаунта"}
        </button>
      </aside>

      <div className="account-content">
        <div aria-label="Разделы личного кабинета" className="account-tabs" role="tablist">
          <button
            aria-controls="account-profile-panel"
            aria-selected={activeTab === "profile"}
            id="account-profile-tab"
            onClick={() => selectTab("profile")}
            role="tab"
            type="button"
          >
            Профиль
          </button>
          <button
            aria-controls="account-security-panel"
            aria-selected={activeTab === "security"}
            id="account-security-tab"
            onClick={() => selectTab("security")}
            role="tab"
            type="button"
          >
            Безопасность
          </button>
          <button
            aria-controls="account-favorites-panel"
            aria-selected={activeTab === "favorites"}
            id="account-favorites-tab"
            onClick={() => selectTab("favorites")}
            role="tab"
            type="button"
          >
            Избранное
            <span>{favorites.length}</span>
          </button>
        </div>

        <div aria-live="polite">
          {feedback === null ? null : (
            <p className="account-feedback" data-tone={feedback.tone} role="status">
              <SystemIcon
                name={feedback.tone === "success" ? "checkCircle" : "warning"}
                size="xs"
              />
              {feedback.text}
            </p>
          )}
        </div>

        {activeTab === "profile" ? (
          <section
            aria-labelledby="account-profile-tab"
            className="account-tab-panel"
            id="account-profile-panel"
            role="tabpanel"
          >
            <header className="account-section-heading">
              <h2>Данные профиля</h2>
              <p>Имя отображается в ваших отзывах, а почта используется для входа.</p>
            </header>
            <form className="account-form" onSubmit={(event) => void saveProfile(event)}>
              <label>
                <span>Имя</span>
                <input
                  autoComplete="name"
                  maxLength={80}
                  minLength={2}
                  onChange={(event) => setDisplayName(event.target.value)}
                  required
                  type="text"
                  value={displayName}
                />
              </label>
              <label>
                <span>Электронная почта</span>
                <input
                  autoComplete="email"
                  maxLength={254}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  type="email"
                  value={email}
                />
              </label>
              <Button disabled={pendingAction !== null} type="submit">
                {pendingAction === "profile" ? "Сохраняем…" : "Сохранить изменения"}
              </Button>
            </form>
            <div className="account-security-link">
              <div>
                <span>Пароль</span>
                <strong aria-label="Пароль скрыт">••••••••••</strong>
              </div>
              <Button onClick={() => selectTab("security")} type="button" variant="outline">
                Изменить
              </Button>
            </div>
          </section>
        ) : null}

        {activeTab === "security" ? (
          <section
            aria-labelledby="account-security-tab"
            className="account-tab-panel"
            id="account-security-panel"
            role="tabpanel"
          >
            <header className="account-section-heading">
              <h2>Смена пароля</h2>
              <p>После сохранения мы завершим все остальные активные сессии аккаунта.</p>
            </header>
            <form
              className="account-form account-password-form"
              onSubmit={(event) => void changePassword(event)}
            >
              <label>
                <span>Текущий пароль</span>
                <input
                  autoComplete="current-password"
                  maxLength={128}
                  minLength={6}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                  type="password"
                  value={currentPassword}
                />
              </label>
              <label>
                <span>Новый пароль</span>
                <input
                  autoComplete="new-password"
                  maxLength={128}
                  minLength={8}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                  type="password"
                  value={newPassword}
                />
                <small>Не менее 8 символов</small>
              </label>
              <label>
                <span>Повторите новый пароль</span>
                <input
                  autoComplete="new-password"
                  maxLength={128}
                  minLength={8}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  required
                  type="password"
                  value={passwordConfirmation}
                />
              </label>
              <Button disabled={pendingAction !== null} type="submit">
                {pendingAction === "password" ? "Обновляем…" : "Изменить пароль"}
              </Button>
            </form>
          </section>
        ) : null}

        {activeTab === "favorites" ? (
          <section
            aria-labelledby="account-favorites-tab"
            className="account-tab-panel account-favorites"
            id="account-favorites-panel"
            role="tabpanel"
          >
            <header className="account-section-heading account-section-heading--favorites">
              <div>
                <h2>Избранные предложения</h2>
                <p>
                  {favorites.length === 0 ? "Список пока пуст" : `Сохранено: ${favorites.length}`}
                </p>
              </div>
              <Button href="/deposits" size="sm" variant="outline">
                Найти вклады
              </Button>
            </header>
            {favorites.length === 0 ? (
              <div className="account-favorites-empty">
                <span aria-hidden="true">
                  <SystemIcon name="heart" size="lg" />
                </span>
                <strong>Здесь будут выбранные продукты</strong>
                <p>Нажимайте на сердце в карточках, чтобы вернуться к предложению позже.</p>
              </div>
            ) : (
              <div className="account-favorites-list">
                {favorites.map((favorite) => (
                  <article
                    className="account-favorite-row"
                    key={`${favorite.kind}-${favorite.publicId}`}
                  >
                    <span aria-hidden="true" className="account-favorite-row__mark">
                      {favorite.bankName.trim().charAt(0).toLocaleUpperCase("ru-RU") || "Б"}
                    </span>
                    <div className="account-favorite-row__copy">
                      <span>{favorite.bankName}</span>
                      <strong>{favorite.name}</strong>
                      <small>
                        {favorite.kind === "deposit" ? "Вклад или счёт" : "Инвестиционный продукт"}
                      </small>
                    </div>
                    <div className="account-favorite-row__actions">
                      <Button href={favorite.href} size="sm" variant="outline">
                        Подробнее
                      </Button>
                      <FavoriteButton appearance="deposit" item={favorite} />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
