import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { license_key, device_id } = await req.json();
    if (!license_key || !device_id) return Response.json({ status: "invalid", message: "بيانات ناقصة" }, { status: 400, headers: cors });
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = createClient(url, key);
    const { data: lic, error } = await db.from("licenses").select("*").eq("license_key", String(license_key).trim()).maybeSingle();
    if (error || !lic) return Response.json({ status: "invalid" }, { headers: cors });
    if (!lic.is_active) return Response.json({ status: "invalid", message: "تم إيقاف هذا الترخيص" }, { headers: cors });
    if (lic.expires_at && new Date(lic.expires_at).getTime() < Date.now()) return Response.json({ status: "expired" }, { headers: cors });
    if (lic.device_id && lic.device_id !== device_id) return Response.json({ status: "already_used", message: "الكود مرتبط بجهاز آخر" }, { headers: cors });
    const { error: updateError } = await db.from("licenses").update({
      device_id, activated_at: lic.activated_at || new Date().toISOString(), last_verified_at: new Date().toISOString()
    }).eq("id", lic.id);
    if (updateError) throw updateError;
    return Response.json({ status: "valid", owner_name: lic.owner_name }, { headers: cors });
  } catch (_e) {
    return Response.json({ status: "invalid", message: "حدث خطأ أثناء التحقق" }, { status: 500, headers: cors });
  }
});
