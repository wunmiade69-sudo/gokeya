-- Allow an MFA-verified Super Admin / Admin to assign staff roles through the
-- protected RPC. The function body already enforces:
--   * aal2 (MFA)
--   * caller role in ('super_admin','admin')
--   * no self-role changes
--   * audit event on every change
-- Previously only service_role had EXECUTE, so the operation was impossible
-- from the browser admin control centre.

grant execute on function public.admin_set_staff_role(uuid, text, text) to authenticated;
