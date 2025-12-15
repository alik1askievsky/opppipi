// src/services/auth.js
import {
  apiFetch,
  saveAccessFromResponseHeaders,
  clearAccessToken,
  getAccessToken,
  getAccessExpiresAt,
} from "./api";

// Нормализуем payload для логина: email или username
function buildLoginPayload(login, password) {
  const l = (login ?? "").trim();
  const isEmail = l.includes("@");

  // Если юзер ввел что-то странное — пусть уйдет и туда и туда (на бэке выберут)
  // Но обычно достаточно как ниже.
  return {
    email: isEmail ? l : "",
    username: isEmail ? "" : l,
    password: password ?? "",
  };
}

/**
 * POST /users
 * По ТЗ: после регистрации вернется refresh + access:
 * - access_token в заголовках
 * - refresh_token в HttpOnly cookie
 */
export async function registerUser({
  name,
  surname,
  username,
  email,
  password,
}) {
  const payload = {
    name: (name ?? "").trim(),
    surname: (surname ?? "").trim(),
    email: (email ?? "").trim(),
    password: password ?? "",
  };

  // Если бэк реально поддерживает username — отправляем
  if (username) payload.username = String(username).trim();

  try {
    const res = await apiFetch("/users", {
      method: "POST",
      body: payload,
      withAuth: false,
    });

    // apiFetch уже сохраняет access из headers, но страховка не мешает
    saveAccessFromResponseHeaders(res.headers);

    const access = getAccessToken();
    if (!access) {
      const err = new Error("Сервер не вернул access_token после регистрации.");
      err.status = 500;
      throw err;
    }

    return {
      access_token: access,
      access_expires_at: getAccessExpiresAt(),
    };
  } catch (err) {
    const status = err?.status;
    const message =
      err?.data?.message ||
      (status === 409
        ? "Пользователь с таким email уже существует."
        : status === 400
        ? "Некорректные данные регистрации."
        : "Не удалось зарегистрироваться.");

    const e = new Error(message);
    e.status = status;
    throw e;
  }
}

/**
 * POST /auth/login
 * По ТЗ: после логина вернется refresh + access:
 * - access_token в заголовках
 * - refresh_token в HttpOnly cookie
 */
export async function login({ login, password }) {
  const payload = buildLoginPayload(login, password);

  try {
    const res = await apiFetch("/auth/login", {
      method: "POST",
      body: payload,
      withAuth: false,
    });

    saveAccessFromResponseHeaders(res.headers);

    const access = getAccessToken();
    if (!access) {
      const err = new Error("Сервер не вернул access_token после входа.");
      err.status = 500;
      throw err;
    }

    return {
      access_token: access,
      access_expires_at: getAccessExpiresAt(),
    };
  } catch (err) {
    const status = err?.status;
    const message =
      err?.data?.message ||
      (status === 401
        ? "Неверный логин или пароль."
        : status === 400
        ? "Некорректные данные для входа."
        : "Не удалось выполнить вход.");

    const e = new Error(message);
    e.status = status;
    throw e;
  }
}

/**
 * POST /auth/logout
 * Важно:
 * - refresh_token уйдет сам (HttpOnly cookie) потому что apiFetch делает credentials: "include"
 * - access_token чистим в памяти JS
 *
 * Чтобы logout НЕ делал лишний /auth/refresh — вызываем withAuth:false,
 * но если access у нас есть — добавим его вручную (по ТЗ logout может ждать access).
 */
export async function logout() {
  try {
    const access = getAccessToken();

    await apiFetch("/auth/logout", {
      method: "POST",
      withAuth: false, // <-- ключевая правка: не делаем refresh перед логаутом
      headers: access ? { access_token: access } : {},
    });
  } catch (e) {
    // UI не ломаем
    console.warn("logout error:", e);
  } finally {
    clearAccessToken();
  }
}
