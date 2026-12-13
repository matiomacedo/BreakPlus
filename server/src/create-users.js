/* Cria as contas de teste IPVC que faltam, sem apagar dados (pedidos, saldo e stock ficam intactos).
   Numa conta que já existe só atualiza o nome, o papel e a foto: nunca a password, o PIN ou o bloqueio.
   Uso: npm run users:create */
require('dotenv').config();
const mongoose = require('mongoose');
const { User } = require('./models');
const { hash } = require('./auth');

const USERS = [
  {
    name: 'Gonçalo Brito Rodrigues',
    email: 'goncalo.rodrigues@ipvc.pt',
    password: 'Goncalo24brites$',
    pin: '6748',
    avatar: '/ProfilePictureUser/goncalo-rodrigues.jpg',
  },
  {
    name: 'Tiago Amorim Jacome',
    email: 'tiagojacome@ipvc.pt',
    password: 'tiago1234',
    pin: '1234',
    avatar: '/ProfilePictureUser/tiago-jacome.jpg',
  },
  {
    name: 'Matio Macedo',
    email: 'matiomacedo@ipvc.pt',
    password: 'matio1234',
    pin: '1234',
    avatar: '/ProfilePictureUser/matio-macedo.jpg',
  },
];

(async () => {
  if (!process.env.MONGODB_URI) throw new Error('Falta MONGODB_URI (server/.env ou variável de ambiente).');
  await mongoose.connect(process.env.MONGODB_URI);

  for (const u of USERS) {
    const result = await User.updateOne(
      { email: u.email.toLowerCase().trim() },
      {
        $set: {
          name: u.name,
          role: 'student',
          roleLabel: 'Estudante',
          avatar: u.avatar,
        },
        $setOnInsert: { passwordHash: hash(u.password), pinHash: hash(u.pin), balance: 10 },
      },
      { upsert: true },
    );
    console.log(result.upsertedCount ? `Conta criada: ${u.email} (PIN ${u.pin})` : `Conta já existia (password e PIN mantidos): ${u.email}`);
  }

  await mongoose.disconnect();
})().catch(async (e) => { console.error(e.message); await mongoose.disconnect(); process.exit(1); });
