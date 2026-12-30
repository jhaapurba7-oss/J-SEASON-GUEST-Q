const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, x-receiver-key, x-item-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function serverKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const keys = JSON.parse(raw);
      if (keys.default) return keys.default;
    } catch { /* try the legacy server-only key below */ }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("Supabase server secret is not configured");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const base = Deno.env.get("SUPABASE_URL");
  if (!base) return json({ error: "SERVER_NOT_CONFIGURED" }, 500);
  let secret: string;
  try { secret = serverKey(); } catch { return json({ error: "SERVER_NOT_CONFIGURED" }, 500); }

  const deviceKey = req.headers.get("x-receiver-key") || "";
  const itemId = Number(req.headers.get("x-item-id"));
  const mime = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string,string>)[mime];
  if (deviceKey.length < 40 || !Number.isSafeInteger(itemId) || itemId <= 0 || !ext) {
    return json({ error: "INVALID_UPLOAD_REQUEST" }, 400);
  }

  const declaredSize = Number(req.headers.get("content-length") || 0);
  if (declaredSize > 5 * 1024 * 1024) return json({ error: "IMAGE_MUST_BE_UNDER_5_MB" }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) return json({ error: "IMAGE_MUST_BE_UNDER_5_MB" }, 413);

  const headers: Record<string,string> = { apikey: secret, "Content-Type": "application/json" };
  // Legacy service-role keys are JWTs. New sb_secret keys are API keys and must
  // be sent on apikey only, not as a Bearer JWT.
  if (!secret.startsWith("sb_secret_")) headers.Authorization = "Bearer " + secret;

  const authorize = await fetch(base + "/rest/v1/rpc/menu_media_authorize", {
    method: "POST", headers, body: JSON.stringify({ p_device_key: deviceKey })
  });
  if (!authorize.ok) return json({ error: "RECEIVER_NOT_AUTHORIZED" }, 401);

  const itemCheck = await fetch(base + "/rest/v1/items?id=eq." + itemId + "&is_listed=eq.true&select=id", {
    headers: { apikey: secret, ...(headers.Authorization ? { Authorization: headers.Authorization } : {}) }
  });
  if (!itemCheck.ok) return json({ error: "ITEM_LOOKUP_FAILED" }, 502);
  const matches = await itemCheck.json();
  if (!Array.isArray(matches) || !matches.length) return json({ error: "ITEM_NOT_FOUND_OR_ARCHIVED" }, 404);

  const path = itemId + "/" + crypto.randomUUID() + "." + ext;
  const upload = await fetch(base + "/storage/v1/object/menu-images/" + path, {
    method: "POST",
    headers: {
      apikey: secret,
      ...(headers.Authorization ? { Authorization: headers.Authorization } : {}),
      "Content-Type": mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "x-upsert": "false"
    },
    body: bytes
  });
  if (!upload.ok) return json({ error: "IMAGE_STORAGE_FAILED" }, 502);

  const imageUrl = base + "/storage/v1/object/public/menu-images/" + path;
  const save = await fetch(base + "/rest/v1/rpc/set_menu_item_image", {
    method: "POST", headers,
    body: JSON.stringify({
      p_item_id: itemId, p_image_url: imageUrl, p_image_path: path, p_device_key: deviceKey
    })
  });
  if (!save.ok) {
    await fetch(base + "/storage/v1/object/menu-images/" + path, {
      method: "DELETE",
      headers: { apikey: secret, ...(headers.Authorization ? { Authorization: headers.Authorization } : {}) }
    }).catch(() => {});
    return json({ error: "IMAGE_METADATA_SAVE_FAILED" }, 502);
  }
  return json({ ok: true, item_id: itemId, image_url: imageUrl });
});
