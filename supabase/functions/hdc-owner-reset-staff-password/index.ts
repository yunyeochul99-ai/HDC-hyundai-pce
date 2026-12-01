import { createClient } from 'npm:@supabase/supabase-js@2.98.0';
const origin = 'https://hdc-hyundai-pce.pages.dev';
const cors = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Cache-Control':'no-store','Vary':'Origin'};
const reply = (error: string | null, status: number) => Response.json({error},{status,headers:cors});
const settings = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
Deno.serve(async (req) => {
  if (req.headers.get('Origin') !== origin) return reply('허용된 운영 화면에서 요청하세요.',403);
  if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
  if (req.method !== 'POST') return reply('지원하지 않는 요청입니다.',405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return reply('다시 로그인하세요.',401);
    const client = createClient(url,anon,{...settings,global:{headers:{Authorization:authorization}}});
    const {data:{user},error:authError}=await client.auth.getUser(authorization.slice(7));
    if (authError || !user?.email) return reply('다시 로그인하세요.',401);
    const owner = await client.rpc('hdc_v2_form_approvals');
    const profiles = await client.rpc('hdc_v2_list_profiles');
    if (owner.error || owner.data?.isOwner !== true || profiles.error || !Array.isArray(profiles.data))
      return reply('공장장 계정만 사용할 수 있습니다.',403);
    const raw = await req.text();
    if(raw.length>4096) return reply('입력 내용을 확인하세요.',400);
    let input;
    try { input=JSON.parse(raw); } catch { return reply('입력 내용을 확인하세요.',400); }
    const {targetId,password,currentPassword}=input ?? {};
    if (typeof targetId !== 'string' || typeof password !== 'string' || password.length < 12 || password.length > 72 ||
        new TextEncoder().encode(password).length > 72 || typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 256)
      return reply('새 비밀번호는 12자 이상, UTF-8 72바이트 이하로 입력하세요.',400);
    const target=profiles.data.find(p=>p.id===targetId);
    if (!target || targetId===user.id || target.is_admin !== false || target.approved !== true)
      return reply('승인된 직원 계정만 선택할 수 있습니다.',403);
    const reauth=createClient(url,anon,settings);
    const check=await reauth.auth.signInWithPassword({email:user.email,password:currentPassword});
    if (check.error || check.data.user?.id!==user.id) return reply('공장장 비밀번호를 확인하세요.',403);
    await reauth.auth.signOut({scope:'local'});
    const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,settings);
    const result=await admin.auth.admin.updateUserById(targetId,{password});
    if(result.error) return reply('계정 변경을 저장하지 못했습니다. 비밀번호 정책과 계정 상태를 확인하세요.',422);
    return reply(null,200);
  } catch {
    return reply('비밀번호 변경 서비스를 사용할 수 없습니다.',503);
  }
});