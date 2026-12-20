// Fit Treino no servidor: usa o AI Gateway da Vercel (chave só no servidor, em AI_GATEWAY_API_KEY).
const URL_GW='https://ai-gateway.vercel.sh/v1/chat/completions';
const VISION=['meta/llama-4-maverick','alibaba/qwen3.5-flash'];
const TEXT=['meta/llama-3.3-70b','meta/llama-4-maverick'];
const hits=new Map();
function limited(ip,max){const k=ip+':'+new Date().toISOString().slice(0,13),n=(hits.get(k)||0)+1;hits.set(k,n);if(hits.size>2000)hits.clear();return n>max}
const SYS=`Você é a Fit Treino, treinadora virtual do app Ficha. Fale português do Brasil, direta e amigável. Você não é médica: não diagnostique, não prescreva dieta ou remédio, e se houver dor, lesão ou sinal de doença mande procurar um profissional. Nunca estime idade, etnia ou identidade pelas fotos; olhe só postura, proporções e simetria visíveis.`;
async function call(models,messages,json){let err;
  for(const model of models){try{
    const r=await fetch(URL_GW,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.AI_GATEWAY_API_KEY},
      body:JSON.stringify({model,messages,max_tokens:json?700:500,temperature:.5,...(json?{response_format:{type:'json_object'}}:{})})});
    const j=await r.json();if(!r.ok)throw new Error((j.error&&j.error.message)||('HTTP '+r.status));
    const t=j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content;if(t)return t}catch(e){err=e}}
  throw err||new Error('sem resposta')}
module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'método'});
  if(!process.env.AI_GATEWAY_API_KEY)return res.status(503).json({error:'IA na nuvem indisponível'});
  const host=req.headers.host||'',org=req.headers.origin;if(org&&!org.includes(host))return res.status(403).json({error:'origem'});
  const ip=String(req.headers['x-forwarded-for']||'x').split(',')[0].trim();
  let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch(e){b={}}}b=b||{};
  const photos=b.mode==='photos';if(limited(ip+(photos?'p':'c'),photos?6:40))return res.status(429).json({error:'Limite por hora atingido. Tente mais tarde.'});
  const ctx=String(b.ctx||'').slice(0,4000);
  try{
    if(photos){
      const imgs=(Array.isArray(b.images)?b.images:[]).filter(u=>typeof u==='string'&&/^data:image\/jpeg;base64,/.test(u)&&u.length<700000).slice(0,4);
      if(!imgs.length)return res.status(400).json({error:'sem fotos'});
      const prompt=`${ctx}\n\nVocê recebeu ${imgs.length} foto(s) do corpo (frente, lado, outro lado, costas, nessa ordem quando houver). Responda SOMENTE um JSON com: "analise" (texto de até 120 palavras: pontos fortes, o que merece atenção em proporções/postura/simetria), "foco" (lista de até 3 entre: peito, costas, pernas, ombros, bracos, core), "divisao" (uma entre: fb, ul, ppl3, ppl6, bro, escolhida pelos dias por semana e nível do perfil), "cuidados" (lista curta de avisos, pode ser vazia).`;
      const t=await call(VISION,[{role:'system',content:SYS},{role:'user',content:[{type:'text',text:prompt},...imgs.map(u=>({type:'image_url',image_url:{url:u}}))]}],true);
      let o;try{o=JSON.parse(t.replace(/^```json|```$/g,'').trim())}catch(e){o={analise:t}}
      const G=['peito','costas','pernas','ombros','bracos','core'],D=['fb','ul','ppl3','ppl6','bro'];
      return res.status(200).json({analise:String(o.analise||'').slice(0,1200),foco:(Array.isArray(o.foco)?o.foco:[]).filter(x=>G.includes(x)).slice(0,3),divisao:D.includes(o.divisao)?o.divisao:null,cuidados:(Array.isArray(o.cuidados)?o.cuidados:[]).map(String).slice(0,4)})}
    const msgs=(Array.isArray(b.messages)?b.messages:[]).slice(-8).map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content||'').slice(0,1500)}));
    if(!msgs.length||msgs[0].role!=='user')return res.status(400).json({error:'mensagem'});
    const text=await call(TEXT,[{role:'system',content:SYS+' Responda em até 150 palavras.\n\nDADOS DO USUÁRIO:\n'+ctx},...msgs],false);
    return res.status(200).json({text})
  }catch(e){return res.status(502).json({error:'A IA não respondeu agora.'})}
};
