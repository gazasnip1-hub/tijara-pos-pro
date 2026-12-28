import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    if (!body.license_key) return Response.json({ message: "ترخيص مفقود" }, { status: 400, headers: cors });
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: lic } = await db.from("licenses").select("is_active,expires_at").eq("license_key", body.license_key).maybeSingle();
    if (!lic || !lic.is_active || (lic.expires_at && new Date(lic.expires_at).getTime() < Date.now())) {
      return Response.json({ message: "الترخيص غير صالح أو منتهي" }, { status: 403, headers: cors });
    }
    const payload = { products: body.products || [], customers: body.customers || [], sales: body.sales || [] };
    const { error } = await db.from("pos_backups").insert({ license_key: body.license_key, payload });
    if (error) throw error;
    return Response.json({ message: "تم حفظ نسخة سحابية جديدة" }, { headers: cors });
  } catch (_e) {
    return Response.json({ message: "فشلت المزامنة" }, { status: 500, headers: cors });
  }
});
