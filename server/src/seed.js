require('dotenv').config();
const mongoose = require('mongoose');
const { User, Product, Order, Transaction, Setting, Slot } = require('./models');
const { hash } = require('./auth');
const { loadSharedData } = require('./shared-data');
const { ensureCatalogue } = require('./catalogue');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const { ITEMS } = loadSharedData();
  await Promise.all([User, Product, Order, Transaction, Setting, Slot].map((m) => m.deleteMany({})));
  await Product.insertMany(ITEMS.map((i) => ({
    itemId: i.id, name: i.name, price: i.price, category: i.category,
    periods: i.periods, photo: i.image || '', stock: i.stock ?? 20,
  })));
  await ensureCatalogue();   // completa subtitle/descrição/fotos/etc. na base de dados nova
  // Contas de demonstração (muda as passwords/PINs antes de qualquer deploy)
  await User.create([
    { name: 'Gonçalo Silva', role: 'student', roleLabel: 'Estudante', email: 'aluno@demo.pt', passwordHash: hash('demo1234'), pinHash: hash('1234'), balance: 12.5, avatar: '/ProfilePictureUser/goncalo.svg' },
    { name: 'Ana Costa', role: 'student', roleLabel: 'Estudante', email: 'ana@demo.pt', passwordHash: hash('demo1234'), pinHash: hash('4321'), balance: 8, avatar: '/ProfilePictureUser/ana.svg' },
    // Contas de teste IPVC (os ficheiros .png dos avatares são criados à parte)
    { name: 'Gonçalo Brito Rodrigues', role: 'student', roleLabel: 'Estudante', email: 'goncalo.rodrigues@ipvc.pt', passwordHash: hash('Goncalo24brites$'), pinHash: hash('6748'), balance: 10, avatar: '/ProfilePictureUser/goncalo-rodrigues.png' },
    { name: 'Tiago Amorim Jacome', role: 'student', roleLabel: 'Estudante', email: 'tiagojacome@ipvc.pt', passwordHash: hash('tiago1234'), pinHash: hash('1234'), balance: 10, avatar: '/ProfilePictureUser/tiago-jacome.png' },
    { name: 'Matio Macedo', role: 'student', roleLabel: 'Estudante', email: 'matiomacedo@ipvc.pt', passwordHash: hash('matio1234'), pinHash: hash('1234'), balance: 10, avatar: '/ProfilePictureUser/matio-macedo.png' },
    // Funcionária do bar: só esta conta entra no terminal (papel "staff")
    { name: 'Rosa Ferreira', role: 'staff', roleLabel: 'Funcionária', email: 'bar@demo.pt', passwordHash: hash('demo1234'), pinHash: hash('9999') },
  ]);
  await Setting.create({ _id: 'bar', paused: false, lastNumber: 100 });
  console.log(`Seed ok: ${ITEMS.length} produtos, 6 utilizadores`);
  console.log('Login: aluno@demo.pt / demo1234 / PIN 1234  ·  ana@demo.pt / demo1234 / PIN 4321  ·  terminal: bar@demo.pt / demo1234 / PIN 9999');
  console.log('Contas IPVC e guia de testes: ver docs/testes.md');
  await mongoose.disconnect();
})();
