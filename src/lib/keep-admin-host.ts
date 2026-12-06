// Test preview serves both customer and admin routes on one protected deployment.
export const KEEP_ADMIN_HOST="";
export function adminHostResponse(_request:Request):Response|null{return null;}
