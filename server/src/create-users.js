/* Cria/atualiza as contas de teste IPVC sem apagar dados (pedidos, saldo e stock ficam intactos).
   Uso: npm run users:create
   As fotos ainda não existem: os caminhos abaixo apontam para ficheiros .png a criar em ProfilePictureUser/. */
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
    avatar: '/ProfilePictureUser/goncalo-rodrigues.png',
  },
  {
    name: 'Tiago Amorim Jacome',
    email: 'tiagojacome@ipvc.pt',
    password: 'tiago1234',
    pin: '1234',
    avatar: '/ProfilePictureUser/tiago-jacome.png',
  },
  {
    name: 'Matio Macedo',
    email: 'matiomacedo@ipvc.pt',
    password: 'matio1234',
    pin: '1234',
    avatar: '/ProfilePictureUser/matio-macedo.png',
  },
];

(async () => {
  if (!process.env.MONGODB_URI) throw new Error('Falta MONGODB_URI (server/.env ou variável de ambiente).');
  await mongoose.connect(process.env.MONGODB_URI);

  for (const u of USERS) {
    await User.updateOne(
      { email: u.email.toLowerCase().trim() },
      {
        $set: {
          name: u.name,
          role: 'student',
          roleLabel: 'Estudante',
          passwordHash: hash(u.password),
          pinHash: hash(u.pin),
          avatar: u.avatar,
          failCount: 0,
          lockUntil: null,
        },
        $setOnInsert: { balance: 10 },
      },
      { upsert: true },
    );
    console.log(`Conta pronta: ${u.email} (PIN ${u.pin})`);
  }

  await mongoose.disconnect();
})().catch(async (e) => { console.error(e.message); await mongoose.disconnect(); process.exit(1); });
