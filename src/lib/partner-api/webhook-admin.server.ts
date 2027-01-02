// Nucleele panoului „Webhooks” din SuperAdmin → Portaluri API, chemate de site și de aplicația de telefon (SA2).
// Cel care cheamă a verificat deja că utilizatorul este superadmin. Secretul webhookului nu se citește aici.
type Target={portal:string;environment:'test'|'live'};
export async function partnerWebhookOverviewCore(data:Target){
 const {webhookStore,publicWebhook}=await import('./webhook.server');const store=await webhookStore();
 return {webhook:publicWebhook(await store.get(data.portal,data.environment)),deliveries:await store.deliveries(data.portal,data.environment,5)};
}
export async function partnerWebhookActionCore(data:Target&{action:'test'|'reactivate'}){
 const {webhookStore,runWebhookWorker}=await import('./webhook.server');const store=await webhookStore(),config=await store.get(data.portal,data.environment);
 if(!config)throw new Error('Webhook inexistent.');
 if(data.action==='reactivate'){const {validateWebhookUrl}=await import('./webhook-security.server');await validateWebhookUrl(config.url);await store.put(data.portal,data.environment,config.url,config.events,null);return {reactivated:true};}
 const id=await store.test(data.portal,data.environment);if(!id)throw new Error('Webhook suspendat. Reactivează înainte de test.');
 await runWebhookWorker(store,fetch,data.portal,data.environment);await store.wake();return {id};
}
