"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type {
  CrmAuthenticatedUser,
  CrmLoginResponse,
  CrmMeResponse
} from "@bank-scanner/contracts/auth";
import type {
  CrmPermissionSummary,
  CrmRoleSummary,
  CrmUserPage,
  CrmUserSummary
} from "@bank-scanner/contracts/identity";

import { apiRequest } from "../lib/api";
import { currentCsrfToken } from "../lib/csrf-token";
import { BanksWorkspace } from "./banks-workspace";
import { CatalogProductsWorkspace } from "./catalog-products-workspace";
import { ConsultationsWorkspace } from "./consultations-workspace";
import { SettingsWorkspace } from "./settings-workspace";
import { FilesWorkspace } from "./files-workspace";
import { ReviewsWorkspace } from "./reviews-workspace";
import { AiAnalysisWorkspace } from "./ai-analysis-workspace";

const csrfStorageKey = "bank-scanner-crm-csrf-v1";

function getSessionStorageItem(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function setSessionStorageItem(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors in private browsing or restricted environments
  }
}

function removeSessionStorageItem(key: string): void {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in private browsing or restricted environments
  }
}

function BrandIcon() {
  return <Image src="/brand-mark.svg" alt="" width={34} height={34} />;
}

type DrawerState = { mode: "create" } | { mode: "roles"; user: CrmUserSummary } | null;
type WorkspaceSection = "banks" | "consultations" | "products" | "files" | "settings" | "users" | "audit" | "reviews" | "ai_analysis";

import { AuditWorkspace } from "./audit-workspace";

function firstAvailableSection(user: CrmAuthenticatedUser): WorkspaceSection {
  if (user.permissions.includes("catalog.read")) return "products";
  if (user.permissions.includes("consultations.read")) return "consultations";
  if (user.permissions.includes("identity.users.manage")) return "users";
  return "settings";
}

function sectionFromLocation(user: CrmAuthenticatedUser): WorkspaceSection {
  const section = window.location.hash.slice(1);
  const validSections = ["banks", "consultations", "products", "files", "settings", "users", "audit", "reviews", "ai_analysis"];
  if (
    validSections.includes(section) &&
    (!["products", "reviews", "ai_analysis"].includes(section) || user.permissions.includes("catalog.read"))
  ) return section as WorkspaceSection;
  return firstAvailableSection(user);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(new Date(value));
}

function roleTone(code: string): string {
  if (code === "administrator") return "blue";
  if (code.includes("consultant")) return "green";
  if (code.includes("editor")) return "amber";
  return "gray";
}

const permissionGroups = [
  { prefix: "catalog.", title: "Вклады и банки" },
  { prefix: "consultations.", title: "Заявки на консультацию" },
  { prefix: "analytics.", title: "Аналитика" },
  { prefix: "site.", title: "Настройки сайта" },
  { prefix: "identity.", title: "Сотрудники и доступы" },
  { prefix: "audit.", title: "Журнал действий" },
  { prefix: "advisory.", title: "Инвестиционные рекомендации" }
] as const;

function NavIcon({ name }: { name: "bank" | "briefcase" | "requests" | "settings" | "users" | "file" | "reviews" }) {
  const paths = {
    reviews: <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />,
    file: (
      <>
        <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path>
        <polyline points="13 2 13 9 20 9"></polyline>
      </>
    ),
    bank: <path d="M3 10h18M5 10V20m4-10V20m6-10V20m4-10V20M3 20h18M12 3 3 8h18Z" />,
    briefcase: <path d="M8 7V5h8v2m-13 4h18v9H3Zm0 0V8h18v3m-11 4h4" />,
    requests: (
      <>
        <path d="M6 3h9l4 4v14H6Z" />
        <path d="M15 3v5h4M9 12h7M9 16h7" />
      </>
    ),
    settings: (
      <path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-3.5a7 7 0 0 0-.1-1l2-1.5-2-3.5-2.5 1a8 8 0 0 0-1.7-1L14.8 3h-4l-.4 3a8 8 0 0 0-1.7 1l-2.4-1-2 3.5 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.5 2.4-1a8 8 0 0 0 1.7 1l.4 3h4l.4-3a8 8 0 0 0 1.7-1l2.4 1 2-3.5-2-1.5a7 7 0 0 0 .1-1Z" />
    ),
    users: (
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    )
  } as const;
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
        {paths[name]}
      </g>
    </svg>
  );
}

function LoginScreen({ onLogin }: { onLogin: (email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onLogin(email, password);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось войти в CRM.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-screen">
      <form className="login-panel" onSubmit={submit}>
        <div className="login-panel__brand">
          <span><BrandIcon /></span> Процент Плюс
        </div>
        <h1>Вход в CRM</h1>
        <p>Управляйте вкладами, банками и доступом редакторов.</p>
        <label>
          Логин
          <input
            autoComplete="username"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="text"
            value={email}
          />
        </label>
        <label>
          Пароль
          <input
            autoComplete="current-password"
            minLength={5}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>
        {error === null ? null : (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <button className="primary-button" disabled={pending} type="submit">
          {pending ? "Входим…" : "Войти"}
        </button>
      </form>
    </main>
  );
}

function RoleTag({ role }: { role: CrmUserSummary["roles"][number] }) {
  return <span className={`role-tag role-tag--${roleTone(role.code)}`}>{role.name}</span>;
}

function EmployeeRow({
  currentUserId,
  onArchive,
  onDelete,
  onEditRoles,
  onToggleStatus,
  user
}: {
  currentUserId: string;
  onArchive: (user: CrmUserSummary) => Promise<void>;
  onDelete: (user: CrmUserSummary) => Promise<void>;
  onEditRoles: (user: CrmUserSummary) => void;
  onToggleStatus: (user: CrmUserSummary) => Promise<void>;
  user: CrmUserSummary;
}) {
  const self = user.publicId === currentUserId;
  return (
    <div className="employee-row">
      <div className="employee-cell employee-cell--person" data-label="Сотрудник">
        <span className="avatar">{initials(user.displayName)}</span>
        <span>
          <strong>{user.displayName}</strong>
          <small>{user.email}</small>
        </span>
      </div>
      <div className="employee-cell employee-cell--roles" data-label="Роли">
        {user.roles.map((role) => (
          <RoleTag key={role.code} role={role} />
        ))}
      </div>
      <div className="employee-cell" data-label="Статус">
        <span className={`status-mark status-mark--${user.status}`}>
          {user.status === "active" ? "Активен" : "Заблокирован"}
        </span>
      </div>
      <time className="employee-cell" data-label="Обновлён" dateTime={user.updatedAt}>
        {formatDate(user.updatedAt)}
      </time>
      <div className="employee-cell employee-cell--actions" data-label="Действие">
        <details>
          <summary aria-label={`Действия: ${user.displayName}`}>•••</summary>
          <div className="action-menu">
            <button onClick={() => onEditRoles(user)} type="button">
              Изменить роли
            </button>
            <button disabled={self} onClick={() => void onToggleStatus(user)} type="button">
              {user.status === "active" ? "Заблокировать" : "Активировать"}
            </button>
            <button
              className="danger-action"
              disabled={self}
              onClick={() => void onArchive(user)}
              type="button"
            >
              Архивировать
            </button>
            <button
              className="danger-action"
              disabled={self}
              onClick={() => void onDelete(user)}
              type="button"
            >
              Удалить навсегда
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}

function ProfileDrawer({
  csrfToken,
  onClose,
  onSaved,
  user
}: {
  csrfToken: string;
  onClose: () => void;
  onSaved: (user: CrmAuthenticatedUser, message: string) => void;
  user: CrmAuthenticatedUser;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email);
  const [profilePassword, setProfilePassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState<"password" | "profile" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("profile");
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiRequest<CrmAuthenticatedUser>(
        "/crm/auth/profile",
        {
          body: JSON.stringify({
            currentPassword: profilePassword,
            displayName: displayName.trim(),
            ...(email.trim() === user.email ? {} : { email: email.trim() })
          }),
          method: "POST"
        },
        csrfToken
      );
      setProfilePassword("");
      onSaved(updated, "Профиль обновлён.");
      setSuccess("Профиль обновлён.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось обновить профиль.");
    } finally {
      setPending(null);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("Новые пароли не совпадают.");
      return;
    }
    setPending("password");
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiRequest<CrmAuthenticatedUser>(
        "/crm/auth/password",
        { body: JSON.stringify({ currentPassword, newPassword }), method: "POST" },
        csrfToken
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      onSaved(updated, "Пароль изменён. Остальные сессии завершены.");
      setSuccess("Пароль изменён. Остальные сессии завершены.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось изменить пароль.");
    } finally {
      setPending(null);
    }
  }

  return (
    <aside aria-label="Настройки профиля" className="employee-drawer profile-drawer">
      <header className="drawer-header">
        <div>
          <h2>Настройки профиля</h2>
          <p>Почта, отображаемое имя и пароль администратора.</p>
        </div>
        <button aria-label="Закрыть" onClick={onClose} type="button">
          ×
        </button>
      </header>
      <div className="profile-drawer__forms">
        <form onSubmit={saveProfile}>
          <h3>Профиль</h3>
          <label>
            Имя
            <input
              onChange={(event) => setDisplayName(event.target.value)}
              required
              value={displayName}
            />
          </label>
          <label>
            Email
            <input
              onChange={(event) => setEmail(event.target.value)}
              required
              type="text"
              value={email}
            />
          </label>
          <label>
            Текущий пароль
            <input
              autoComplete="current-password"
              onChange={(event) => setProfilePassword(event.target.value)}
              required
              type="password"
              value={profilePassword}
            />
          </label>
          <button className="primary-button" disabled={pending !== null} type="submit">
            {pending === "profile" ? "Сохраняем…" : "Сохранить профиль"}
          </button>
        </form>
        <form onSubmit={savePassword}>
          <h3>Новый пароль</h3>
          <label>
            Текущий пароль
            <input
              autoComplete="current-password"
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
              type="password"
              value={currentPassword}
            />
          </label>
          <label>
            Новый пароль
            <input
              autoComplete="new-password"
              minLength={12}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              type="password"
              value={newPassword}
            />
            <small>Не менее 12 символов.</small>
          </label>
          <label>
            Повторите пароль
            <input
              autoComplete="new-password"
              minLength={12}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              type="password"
              value={confirmPassword}
            />
          </label>
          <button className="secondary-button" disabled={pending !== null} type="submit">
            {pending === "password" ? "Меняем…" : "Изменить пароль"}
          </button>
        </form>
        {error === null ? null : (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {success === null ? null : (
          <div className="page-message" role="status">
            {success}
          </div>
        )}
      </div>
    </aside>
  );
}

function EmployeeDrawer({
  drawer,
  onClose,
  onCreate,
  onSaveRoles,
  permissions,
  roles
}: {
  drawer: Exclude<DrawerState, null>;
  onClose: () => void;
  onCreate: (input: {
    displayName: string;
    email: string;
    password: string;
    permissionCodes: string[];
    roleName: string;
  }) => Promise<void>;
  onSaveRoles: (user: CrmUserSummary, roleCodes: string[]) => Promise<void>;
  permissions: CrmPermissionSummary[];
  roles: CrmRoleSummary[];
}) {
  const existingCodes = drawer.mode === "roles" ? drawer.user.roles.map((role) => role.code) : [];
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleName, setRoleName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<string[]>(existingCodes);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function toggleRole(code: string) {
    setSelectedRoles((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code]
    );
  }

  function togglePermission(code: string) {
    setSelectedPermissions((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code]
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (drawer.mode === "create") {
      if (roleName.trim().length === 0) {
        setError("Укажите название роли.");
        return;
      }
      if (selectedPermissions.length === 0) {
        setError("Выберите хотя бы одно полномочие.");
        return;
      }
    } else if (selectedRoles.length === 0) {
      setError("Выберите хотя бы одну роль.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (drawer.mode === "create") {
        await onCreate({
          displayName,
          email,
          password,
          permissionCodes: selectedPermissions,
          roleName
        });
      } else {
        await onSaveRoles(drawer.user, selectedRoles);
      }
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить сотрудника.");
    } finally {
      setPending(false);
    }
  }

  return (
    <aside
      aria-label={drawer.mode === "create" ? "Добавить сотрудника" : "Изменить роли"}
      className="employee-drawer"
    >
      <form onSubmit={submit}>
        <div className="drawer-header">
          <div>
            <h2>{drawer.mode === "create" ? "Добавить сотрудника" : "Изменить роли"}</h2>
            {drawer.mode === "roles" ? <p>{drawer.user.displayName}</p> : null}
          </div>
          <button aria-label="Закрыть" className="icon-button" onClick={onClose} type="button">
            ×
          </button>
        </div>

        <div className="drawer-body">
          {drawer.mode === "create" ? (
            <>
              <label>
                Имя
                <input
                  maxLength={200}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Мария Кузнецова"
                  required
                  value={displayName}
                />
              </label>
              <label>
                Email
                <input
                  autoComplete="off"
                  maxLength={320}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="maria@example.invalid"
                  required
                  type="email"
                  value={email}
                />
              </label>
              <label>
                Временный пароль
                <input
                  autoComplete="new-password"
                  minLength={6}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
                <small>От 6 до 128 символов</small>
              </label>
              <label>
                Название роли
                <input
                  maxLength={100}
                  onChange={(event) => setRoleName(event.target.value)}
                  placeholder="Например, редактор вкладов"
                  required
                  value={roleName}
                />
                <small>Название будет отображаться в списке сотрудников.</small>
              </label>
            </>
          ) : null}

          {drawer.mode === "create" ? (
            <fieldset className="permission-picker">
              <legend>Полномочия</legend>
              <div className="permission-picker__heading">
                <small>Отметьте разделы и действия, доступные сотруднику.</small>
                <span>{selectedPermissions.length} выбрано</span>
              </div>
              <div className="permission-picker__actions">
                <button
                  onClick={() =>
                    setSelectedPermissions(
                      permissions.filter((item) => item.assignable).map((item) => item.code)
                    )
                  }
                  type="button"
                >
                  Выбрать всё
                </button>
                <button onClick={() => setSelectedPermissions([])} type="button">
                  Снять всё
                </button>
              </div>
              <div className="permission-picker__groups">
                {permissionGroups.map((group) => {
                  const items = permissions.filter((permission) =>
                    permission.code.startsWith(group.prefix)
                  );
                  return items.length === 0 ? null : (
                    <section className="permission-group" key={group.prefix}>
                      <h3>{group.title}</h3>
                      {items.map((permission) => (
                        <label
                          className={`permission-option${
                            permission.assignable ? "" : " permission-option--disabled"
                          }`}
                          key={permission.code}
                        >
                          <input
                            checked={selectedPermissions.includes(permission.code)}
                            disabled={!permission.assignable}
                            onChange={() => togglePermission(permission.code)}
                            type="checkbox"
                          />
                          <span>
                            <strong>{permission.name}</strong>
                            {permission.description === null &&
                            permission.restrictionReason === null ? null : (
                              <small>
                                {permission.restrictionReason ?? permission.description}
                              </small>
                            )}
                          </span>
                        </label>
                      ))}
                    </section>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            <fieldset>
              <legend>Роли</legend>
              {roles.map((role) => (
                <label
                  className={`role-option${role.assignable ? "" : " role-option--disabled"}`}
                  key={role.code}
                >
                  <input
                    checked={selectedRoles.includes(role.code)}
                    disabled={!role.assignable}
                    onChange={() => toggleRole(role.code)}
                    type="checkbox"
                  />
                  <span>
                    <strong>{role.name}</strong>
                    <small>{role.restrictionReason ?? role.description}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          {error === null ? null : (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="drawer-footer">
          <button className="secondary-button" onClick={onClose} type="button">
            Отмена
          </button>
          <button className="primary-button" disabled={pending} type="submit">
            {pending ? "Сохраняем…" : drawer.mode === "create" ? "Создать" : "Сохранить"}
          </button>
        </div>
      </form>
    </aside>
  );
}

export function CrmApplication() {
  const [currentUser, setCurrentUser] = useState<CrmAuthenticatedUser | null>(null);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>("products");
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [users, setUsers] = useState<CrmUserSummary[]>([]);
  const [roles, setRoles] = useState<CrmRoleSummary[]>([]);
  const [permissions, setPermissions] = useState<CrmPermissionSummary[]>([]);
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newConsultationsCount, setNewConsultationsCount] = useState<number>(0);
  const [newReviewsCount, setNewReviewsCount] = useState(0);
  const [reviewsRevision, setReviewsRevision] = useState(0);
  const refreshReviewCount = useCallback(() => setReviewsRevision(value => value + 1), []);

  useEffect(() => {
    if (!currentUser?.permissions.includes("catalog.read")) return;
    let active = true;
    let latestRequest = 0;
    const check = async () => {
      const id = ++latestRequest;
      try {
        const result = await apiRequest<{ count: number }>("/crm/reviews/unread-count");
        if (active && id === latestRequest) setNewReviewsCount(result.count);
      } catch { /* Keep the last confirmed count during a temporary network failure. */ }
    };
    void check();
    const timer = window.setInterval(() => void check(), 30000);
    const onFocus = () => { void check(); };
    window.addEventListener("focus", onFocus);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [currentUser, reviewsRevision]);

  useEffect(() => {
    if (!initializing && currentUser && activeSection) {
      const url = new URL(window.location.href);
      url.hash = activeSection;
      if (activeSection !== "products") url.searchParams.delete("card");
      window.history.replaceState(null, "", url);
    }
  }, [activeSection, initializing, currentUser]);

  useEffect(() => {
    if (!currentUser?.permissions.includes("consultations.read")) return;
    let mounted = true;
    const checkNew = () => {
      apiRequest<{ items: unknown[]; nextCursor?: string | null }>(
        "/crm/consultation-requests?status=new&limit=100",
        { method: "GET" },
        csrfToken ?? undefined
      )
        .then((res) => {
          if (mounted && res && Array.isArray(res.items)) {
            setNewConsultationsCount(res.items.length + (res.nextCursor ? 1 : 0));
          }
        })
        .catch(() => {});
    };
    checkNew();
    const timer = setInterval(checkNew, 30000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [currentUser, csrfToken]);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const [userPage, roleItems, permissionItems] = await Promise.all([
        apiRequest<CrmUserPage>("/crm/users?limit=100"),
        apiRequest<CrmRoleSummary[]>("/crm/roles"),
        apiRequest<CrmPermissionSummary[]>("/crm/permissions")
      ]);
      setUsers(userPage.items);
      setRoles(roleItems);
      setPermissions(permissionItems);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить CRM.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    // Safety timeout: Never leave user stuck on "Загружаем CRM…" for more than 4 seconds
    const safetyTimer = window.setTimeout(() => {
      if (mounted) {
        setInitializing(false);
      }
    }, 4000);

    const storedCsrf = currentCsrfToken() ?? getSessionStorageItem(csrfStorageKey);
    if (!storedCsrf) {
      window.clearTimeout(safetyTimer);
      queueMicrotask(() => {
        setInitializing(false);
      });
      return;
    }

    void apiRequest<CrmMeResponse>("/crm/auth/me")
      .then((response) => {
        if (!mounted) return;
        setCsrfToken(storedCsrf);
        setCurrentUser(response.user);
        const section = sectionFromLocation(response.user);
        setActiveSection(section);
        if (section === "users") {
          void loadEmployees();
        }
      })
      .catch(() => {
        removeSessionStorageItem(csrfStorageKey);
        if (mounted) {
          setCurrentUser(null);
          setCsrfToken(null);
        }
      })
      .finally(() => {
        window.clearTimeout(safetyTimer);
        if (mounted) {
          setInitializing(false);
        }
      });

    return () => {
      mounted = false;
      window.clearTimeout(safetyTimer);
    };
  }, [loadEmployees]);

  useEffect(() => {
    if (!currentUser) return;
    const navigate = () => {
      const section = sectionFromLocation(currentUser);
      setActiveSection(section);
      if (section === "users") void loadEmployees();
    };
    window.addEventListener("popstate", navigate);
    window.addEventListener("hashchange", navigate);
    return () => {
      window.removeEventListener("popstate", navigate);
      window.removeEventListener("hashchange", navigate);
    };
  }, [currentUser, loadEmployees]);

  async function login(email: string, password: string) {
    const response = await apiRequest<CrmLoginResponse>("/crm/auth/login", {
      body: JSON.stringify({ email, password }),
      method: "POST"
    });
    setSessionStorageItem(csrfStorageKey, response.csrfToken);
    setCsrfToken(response.csrfToken);
    setCurrentUser(response.user);
    const section = sectionFromLocation(response.user);
    setActiveSection(section);
    if (section === "users") await loadEmployees();
  }

  async function logout() {
    if (csrfToken !== null) {
      await apiRequest<void>("/crm/auth/logout", { method: "POST" }, csrfToken).catch(
        () => undefined
      );
    }
    removeSessionStorageItem(csrfStorageKey);
    setCurrentUser(null);
    setCsrfToken(null);
    setUsers([]);
  }

  async function createUser(input: {
    displayName: string;
    email: string;
    password: string;
    permissionCodes: string[];
    roleName: string;
  }) {
    if (csrfToken === null) throw new Error("CRM-сессия истекла.");
    const created = await apiRequest<CrmUserSummary>(
      "/crm/users",
      { body: JSON.stringify(input), method: "POST" },
      csrfToken
    );
    setUsers((current) => [created, ...current]);
    setNotice("Сотрудник создан.");
  }

  async function toggleStatus(user: CrmUserSummary) {
    if (csrfToken === null) return;
    try {
      const updated = await apiRequest<CrmUserSummary>(
        `/crm/users/${user.publicId}`,
        {
          body: JSON.stringify({
            revision: user.revision,
            status: user.status === "active" ? "blocked" : "active"
          }),
          method: "PATCH"
        },
        csrfToken
      );
      setUsers((current) =>
        current.map((item) => (item.publicId === updated.publicId ? updated : item))
      );
      setNotice(updated.status === "active" ? "Сотрудник активирован." : "Сотрудник заблокирован.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось изменить статус.");
    }
  }

  async function archiveUser(user: CrmUserSummary) {
    if (csrfToken === null || !window.confirm(`Архивировать сотрудника «${user.displayName}»?`))
      return;
    try {
      await apiRequest<CrmUserSummary>(
        `/crm/users/${user.publicId}/archive`,
        { body: JSON.stringify({ revision: user.revision }), method: "POST" },
        csrfToken
      );
      setUsers((current) => current.filter((item) => item.publicId !== user.publicId));
      setNotice("Сотрудник архивирован.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось архивировать сотрудника.");
    }
  }

  async function deleteUser(user: CrmUserSummary) {
    if (
      csrfToken === null ||
      !window.confirm(
        `Удалить сотрудника «${user.displayName}» навсегда? Аккаунт, роли и все его сессии будут удалены. Это действие нельзя отменить.`
      )
    )
      return;
    try {
      await apiRequest<void>(
        `/crm/users/${user.publicId}`,
        { body: JSON.stringify({ revision: user.revision }), method: "DELETE" },
        csrfToken
      );
      setUsers((current) => current.filter((item) => item.publicId !== user.publicId));
      setNotice("Сотрудник удалён навсегда.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось удалить сотрудника.");
    }
  }

  async function saveRoles(user: CrmUserSummary, roleCodes: string[]) {
    if (csrfToken === null) throw new Error("CRM-сессия истекла.");
    const existing = new Set(user.roles.map((role) => role.code));
    const desired = new Set(roleCodes);
    let current = user;
    for (const code of user.roles.map((role) => role.code).filter((code) => !desired.has(code))) {
      current = await apiRequest<CrmUserSummary>(
        `/crm/users/${current.publicId}/roles/${code}`,
        { body: JSON.stringify({ revision: current.revision }), method: "DELETE" },
        csrfToken
      );
    }
    for (const code of roleCodes.filter((code) => !existing.has(code))) {
      current = await apiRequest<CrmUserSummary>(
        `/crm/users/${current.publicId}/roles`,
        { body: JSON.stringify({ revision: current.revision, roleCode: code }), method: "POST" },
        csrfToken
      );
    }
    setUsers((items) => items.map((item) => (item.publicId === current.publicId ? current : item)));
    setNotice("Роли сотрудника обновлены.");
  }

  const summary = useMemo(
    () => ({
      active: users.filter((user) => user.status === "active").length,
      blocked: users.filter((user) => user.status === "blocked").length
    }),
    [users]
  );

  if (initializing) {
    return <main className="loading-screen">Загружаем CRM…</main>;
  }
  if (currentUser === null) {
    return <LoginScreen onLogin={login} />;
  }

  const canManageUsers = currentUser.permissions.includes("identity.users.manage");
  const canReadReviews = currentUser.permissions.includes("catalog.read");
  const canReadConsultations = currentUser.permissions.includes("consultations.read");
  const canManageSettings =
    currentUser.permissions.includes("site.settings.manage") ||
    currentUser.roles.includes("administrator");

  return (
    <div className="crm-shell">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`sidebar${sidebarOpen ? " sidebar--open" : ""}`}>

        {/* Brand */}
        <div className="sidebar__brand">
          <span className="sidebar__brand-icon"><BrandIcon /></span>
          <div className="sidebar__brand-text">
            <strong>Процент Плюс</strong>
            <span>CRM</span>
          </div>
        </div>

        {/* Navigation */}
        <nav aria-label="Разделы CRM" className="sidebar__nav">
          <p className="sidebar__section-label">Контент</p>

          <button
            aria-current={activeSection === "products" ? "page" : undefined}
            className={`sidebar__item${activeSection === "products" ? " sidebar__item--active" : ""}`}
            onClick={() => { setDrawer(null); setActiveSection("products"); setSidebarOpen(false); }}
            type="button"
          >
            <NavIcon name="briefcase" />
            <span>Вклады</span>
          </button>

          <button
            aria-current={activeSection === "banks" ? "page" : undefined}
            className={`sidebar__item${activeSection === "banks" ? " sidebar__item--active" : ""}`}
            onClick={() => { setDrawer(null); setActiveSection("banks"); setSidebarOpen(false); }}
            type="button"
          >
            <NavIcon name="bank" />
              <span>Банки</span>
          </button>

          <button
            aria-current={activeSection === "ai_analysis" ? "page" : undefined}
            className={`sidebar__item${activeSection === "ai_analysis" ? " sidebar__item--active" : ""}`}
            onClick={() => { setDrawer(null); setActiveSection("ai_analysis"); setSidebarOpen(false); }}
            type="button"
            title="Автономный каталог и анализ ставок"
          >
            <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
              <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
                <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
                <path d="M19 3v4M21 5h-4M5 19v2M6 20H4" />
              </g>
            </svg>
            <span>ИИ Анализ</span>
          </button>

          {canReadReviews ? (
            <button
              aria-label="Отзывы"
              aria-current={activeSection === "reviews" ? "page" : undefined}
              className={`sidebar__item${activeSection === "reviews" ? " sidebar__item--active" : ""}`}
              onClick={() => { setDrawer(null); setActiveSection("reviews"); setSidebarOpen(false); }}
              type="button"
              title="Отзывы"
            >
              <NavIcon name="reviews" />
              <span>Отзывы</span>
              {newReviewsCount > 0 ? <span className="sidebar__badge" aria-label={`Новых отзывов: ${newReviewsCount}`}>{newReviewsCount > 99 ? "99+" : newReviewsCount}</span> : null}
            </button>
          ) : null}

          {canReadConsultations ? (
            <button
              aria-current={activeSection === "consultations" ? "page" : undefined}
              className={`sidebar__item${activeSection === "consultations" ? " sidebar__item--active" : ""}`}
              onClick={() => { setDrawer(null); setActiveSection("consultations"); setSidebarOpen(false); }}
              type="button"
            >
              <NavIcon name="requests" />
              <span>Заявки</span>
              {newConsultationsCount > 0 ? (
                <span className="sidebar__badge">
                  {newConsultationsCount >= 100 ? "99+" : newConsultationsCount}
                </span>
              ) : null}
            </button>
          ) : null}

          {canManageUsers || canManageSettings ? (
            <p className="sidebar__section-label">Управление</p>
          ) : null}


          <button
            aria-current={activeSection === "files" ? "page" : undefined}
            className={`sidebar__item${activeSection === "files" ? " sidebar__item--active" : ""}`}
            onClick={() => { setDrawer(null); setActiveSection("files"); setSidebarOpen(false); }}
            type="button"
          >
            <NavIcon name="file" />
            <span>Файлы</span>
          </button>


          {canManageUsers ? (
            <button
              aria-current={activeSection === "users" ? "page" : undefined}
              className={`sidebar__item${activeSection === "users" ? " sidebar__item--active" : ""}`}
              onClick={() => { setActiveSection("users"); void loadEmployees(); setSidebarOpen(false); }}
              type="button"
            >
              <NavIcon name="users" />
              <span>Редакторы</span>
            </button>
          ) : null}

          {canManageSettings ? (
            <button
              aria-current={activeSection === "settings" ? "page" : undefined}
              className={`sidebar__item${activeSection === "settings" ? " sidebar__item--active" : ""}`}
              onClick={() => { setDrawer(null); setActiveSection("settings"); setSidebarOpen(false); }}
              type="button"
            >
              <NavIcon name="settings" />
              <span>Настройки</span>
            </button>
          ) : null}

          {canManageUsers ? (
            <button
              aria-current={activeSection === "audit" ? "page" : undefined}
              className={`sidebar__item${activeSection === "audit" ? " sidebar__item--active" : ""}`}
              onClick={() => { setDrawer(null); setActiveSection("audit"); setSidebarOpen(false); }}
              type="button"
            >
              <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
                <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
                  <circle cx="12" cy="12" r="9" />
                  <polyline points="12 7 12 12 15 15" />
                </g>
              </svg>
              <span>Журнал</span>
            </button>
          ) : null}
        </nav>

        {/* User block at bottom */}
        <div className="sidebar__footer">
          <button className="sidebar__user" onClick={() => { setProfileOpen(true); setSidebarOpen(false); }} type="button">
            <span className="avatar avatar--small">{initials(currentUser.displayName)}</span>
            <div className="sidebar__user-info">
              <strong>{currentUser.displayName}</strong>
              <small>{currentUser.roles.includes("administrator") ? "Администратор" : "Сотрудник"}</small>
            </div>
          </button>
          <button className="sidebar__logout-icon" onClick={() => void logout()} type="button" title="Выйти">
            <svg fill="none" height="18" viewBox="0 0 24 24" width="18">
              <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </g>
            </svg>
          </button>
        </div>

      </aside>

      <main className="crm-main">
        <header className="crm-topbar">
          {/* Mobile hamburger */}
          <button
            className="sidebar-toggle"
            onClick={() => setSidebarOpen((v) => !v)}
            type="button"
            aria-label="Открыть меню"
          >
            <svg fill="none" height="20" viewBox="0 0 24 24" width="20">
              <g stroke="currentColor" strokeLinecap="round" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </g>
            </svg>
          </button>
          <h1>
            {activeSection === "banks"
              ? "Банки"
              : activeSection === "products"
                ? "Карточки вкладов"
                : activeSection === "ai_analysis"
                  ? "Автономный каталог и анализ ставок"
                  : activeSection === "consultations"
                    ? "Заявки на консультацию"
                    : activeSection === "reviews"
                      ? "Отзывы"
                    : activeSection === "settings"
                      ? "Настройки"
                    : activeSection === "files"
                      ? "Файлы"
                    : activeSection === "audit"
                      ? "Журнал действий"
                      : "Редакторы"}
          </h1>
        </header>

        {activeSection === "banks" ? (
          <BanksWorkspace csrfToken={csrfToken!} currentUser={currentUser} />
        ) : activeSection === "products" ? (
          <CatalogProductsWorkspace csrfToken={csrfToken!} currentUser={currentUser} />
        ) : activeSection === "ai_analysis" ? (
          <AiAnalysisWorkspace csrfToken={csrfToken!} currentUser={currentUser} />
        ) : activeSection === "consultations" ? (
          <ConsultationsWorkspace csrfToken={csrfToken!} currentUser={currentUser} />
        
        ) : activeSection === "reviews" ? (
          canReadReviews ? <ReviewsWorkspace csrfToken={csrfToken!} canManage={currentUser.permissions.includes("catalog.bank.write")} onReviewsChanged={refreshReviewCount} /> : <p role="alert">Нет доступа к отзывам.</p>
) : activeSection === "settings" ? (
          <SettingsWorkspace csrfToken={csrfToken!} />
        ) : activeSection === "files" ? (
          <FilesWorkspace csrfToken={csrfToken!} />
        ) : activeSection === "audit" ? (
          <AuditWorkspace csrfToken={csrfToken!} />
        ) : (
          <div className="crm-content" style={{ padding: "32px 40px", background: "#f9fafb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
            <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <div>
                <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Редакторы</h1>
                <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#16a34a', fontWeight: 500 }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
                    {users.length} сотрудников
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#3b82f6', fontWeight: 500 }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#3b82f6' }} />
                    {summary.active} активных
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#ef4444', fontWeight: 500 }}>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }} />
                    {summary.blocked} заблокированных
                  </span>
                </div>
              </div>
              <button
                className="primary-button"
                onClick={() => setDrawer({ mode: "create" })}
                type="button"
                style={{ padding: '10px 24px', borderRadius: '12px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.2)' }}
              >
                <span style={{ fontSize: '18px' }}>＋</span> Добавить сотрудника
              </button>
            </div>

            {error === null ? null : (
              <div className="page-message page-message--error" role="alert">
                {error}
                <button aria-label="Закрыть" onClick={() => setError(null)} type="button">
                  ×
                </button>
              </div>
            )}
            {notice === null ? null : (
              <div className="page-message" role="status">
                {notice}
                <button aria-label="Закрыть" onClick={() => setNotice(null)} type="button">
                  ×
                </button>
              </div>
            )}

            <section aria-busy={loading} className="employee-table">
              <div aria-hidden="true" className="employee-table__head">
                <span>Сотрудник</span>
                <span>Роли</span>
                <span>Статус</span>
                <span>Обновлён</span>
                <span>Действие</span>
              </div>
              {loading && users.length === 0 ? (
                <div className="table-empty">Загрузка сотрудников…</div>
              ) : users.length === 0 ? (
                <div className="table-empty">Сотрудники не найдены.</div>
              ) : (
                users.map((user) => (
                  <EmployeeRow
                    currentUserId={currentUser.publicId}
                    key={user.publicId}
                    onArchive={archiveUser}
                    onDelete={deleteUser}
                    onEditRoles={(selected) => setDrawer({ mode: "roles", user: selected })}
                    onToggleStatus={toggleStatus}
                    user={user}
                  />
                ))
              )}
            </section>
          </div>
        )}
      </main>

      {activeSection !== "users" || drawer === null ? null : (
        <>
          <button
            aria-label="Закрыть панель"
            className="drawer-scrim"
            onClick={() => setDrawer(null)}
            type="button"
          />
          <EmployeeDrawer
            drawer={drawer}
            key={drawer.mode === "create" ? "create" : drawer.user.publicId}
            onClose={() => setDrawer(null)}
            onCreate={createUser}
            onSaveRoles={saveRoles}
            permissions={permissions}
            roles={roles}
          />
        </>
      )}
      {!profileOpen ? null : (
        <>
          <button
            aria-label="Закрыть настройки профиля"
            className="drawer-scrim"
            onClick={() => setProfileOpen(false)}
            type="button"
          />
          <ProfileDrawer
            csrfToken={csrfToken!}
            onClose={() => setProfileOpen(false)}
            onSaved={(updated, message) => {
              setCurrentUser(updated);
              setNotice(message);
            }}
            user={currentUser}
          />
        </>
      )}
    </div>
  );
}
