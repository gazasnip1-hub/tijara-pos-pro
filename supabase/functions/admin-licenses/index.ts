import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") || "";
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = auth.replace("Bearer ", "");
    const { data: userData, error: userError } = await db.auth.getUser(token);
    const admins = (Deno.env.get("ADMIN_USER_IDS") || "").split(",").map(x => x.trim()).filter(Boolean);
    if (userError || !userData.user || !admins.includes(userData.user.id)) return Response.json({ error: "غير مصرح" }, { status: 403, headers: cors });
    const body = await req.json();
    if (body.action === "create") {
      const license_key = body.license_key || crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase();
      const { data, error } = await db.from("licenses").insert({
        license_key, owner_name: body.owner_name || null, phone: body.phone || null,
        expires_at: body.expires_at || null, is_active: true
      }).select().single();
      if (error) throw error;
      return Response.json({ license: data }, { headers: cors });
    }
    if (body.action === "list") {
      const { data, error } = await db.from("licenses").select("*").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      return Response.json({ licenses: data }, { headers: cors });
    }
    if (body.action === "toggle") {
      const { error } = await db.from("licenses").update({ is_active: !!body.is_active }).eq("id", body.id);
      if (error) throw error;
      return Response.json({ ok: true }, { headers: cors });
    }
    if (body.action === "reset-device") {
      const { error } = await db.from("licenses").update({ device_id: null, activated_at: null }).eq("id", body.id);
      if (error) throw error;
      return Response.json({ ok: true }, { headers: cors });
    }
    return Response.json({ error: "عملية غير معروفة" }, { status: 400, headers: cors });
  } catch (_e) {
    return Response.json({ error: "تعذر تنفيذ العملية" }, { status: 500, headers: cors });
  }
});
