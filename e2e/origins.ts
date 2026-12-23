const offset = Number(process.env.IDG_E2E_PORT_OFFSET ?? 0);
if (!Number.isInteger(offset) || offset < 0 || offset + 4184 > 65535) {
  throw new Error('IDG_E2E_PORT_OFFSET deve ser um inteiro que mantenha as portas entre 3100 e 65535.');
}

export const ports = { api: 3100 + offset, public: 4173 + offset, admin: 4174 + offset,
  publicDev: 4183 + offset, adminDev: 4184 + offset };
export const localOrigin = (port: number) => 'http://127.0.0.1:' + port;
