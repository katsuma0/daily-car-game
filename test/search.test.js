import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carId, exactMatches, normalize, searchCars } from '../js/rules.js';
import { carsFrom, loadCars } from './helpers.js';

const names = (cars) => cars.map((car) => car.name);
const find = (query) => names(searchCars(loadCars().cars, query));

test('normalize ignores case, spaces and punctuation', () => {
  assert.equal(normalize('CR-V'), 'crv');
  assert.equal(normalize('  cr v '), 'crv');
  assert.equal(normalize('F-150'), 'f150');
  assert.equal(normalize('MX-5 Miata'), 'mx5miata');
  assert.equal(normalize('Town & Country'), 'towncountry');
  assert.equal(normalize('ID. Buzz'), 'idbuzz');
  assert.equal(normalize('Huracán'), 'huracan');
  assert.equal(normalize('!!!'), '');
});

test('the brief’s examples: crv, cr-v, f150 and mx5 all work', () => {
  assert.equal(find('crv')[0], 'Honda CR-V');
  assert.equal(find('cr-v')[0], 'Honda CR-V');
  assert.equal(find('CR V')[0], 'Honda CR-V');
  assert.equal(find('f150')[0], 'Ford F-150');
  assert.equal(find('F 150')[0], 'Ford F-150');
  assert.equal(find('mx5')[0], 'Mazda MX-5 Miata');
  assert.equal(find('mx-5')[0], 'Mazda MX-5 Miata');
});

test('exact model matches come first, then models that start with the text, then the rest', () => {
  const cars = carsFrom([
    ',Jeep,Grand Cherokee,Stellantis,USA,SUV,Midsize,Gas,1993,yes,',
    ',Jeep,Cherokee,Stellantis,USA,SUV,Compact,Gas,1974,yes,',
    ',Acme,Cherokee Chief,Acme,USA,SUV,Midsize,Gas,1980,no,',
    ',Cherokee Motors,Brave,Cherokee Motors,USA,SUV,Midsize,Gas,1990,no,',
    ',Acme,Xcherokeex,Acme,USA,SUV,Midsize,Gas,1991,no,',
    ',Acme,Unrelated,Acme,USA,SUV,Midsize,Gas,1992,no,',
  ]);
  assert.deepEqual(names(searchCars(cars, 'cherokee')), [
    'Jeep Cherokee', // exact model
    'Acme Cherokee Chief', // model starts with it
    'Cherokee Motors Brave', // make starts with it
    'Jeep Grand Cherokee', // a later word starts with it
    'Acme Xcherokeex', // it's in there somewhere
  ]);
});

test('ranking on the real data', () => {
  const civic = find('civic');
  assert.equal(civic[0], 'Honda Civic');
  assert.equal(civic[1], 'Honda Civic Type R');

  const f150 = find('f-150');
  assert.deepEqual(f150.slice(0, 2), ['Ford F-150', 'Ford F-150 Lightning']);

  const golf = find('golf');
  assert.equal(golf[0], 'Volkswagen Golf');

  const cherokee = find('cherokee');
  assert.equal(cherokee[0], 'Jeep Cherokee');
  assert.ok(cherokee.includes('Jeep Grand Cherokee'));
  assert.ok(cherokee.indexOf('Jeep Cherokee') < cherokee.indexOf('Jeep Grand Cherokee'));
});

test('ties are alphabetical by model', () => {
  const silverado = find('silverado');
  assert.deepEqual(silverado.slice(0, 2), ['Chevrolet Silverado 1500', 'Chevrolet Silverado 2500HD']);
  const results = find('ca');
  const starts = results.filter((name) => normalize(name.split(' ').slice(1).join('')).startsWith('ca'));
  const models = starts.map((name) => name.split(' ').slice(1).join(' ').toLowerCase());
  assert.ok(models.length > 3);
  assert.deepEqual(models, [...models].sort());
});

test('typing a make lists its cars', () => {
  const tesla = find('tesla');
  assert.ok(tesla.length >= 5);
  assert.ok(tesla.every((name) => name.startsWith('Tesla ')));
  assert.ok(find('land rover').every((name) => name.startsWith('Land Rover ')));
});

test('make plus model works, with or without the space', () => {
  assert.equal(find('honda civic')[0], 'Honda Civic');
  assert.equal(find('hondacivic')[0], 'Honda Civic');
  assert.equal(find('toyota rav4')[0], 'Toyota RAV4');
  assert.equal(find('toyota rav 4')[0], 'Toyota RAV4');
  assert.equal(find('ford f150 light')[0], 'Ford F-150 Lightning');
  assert.equal(find('mazda 3')[0], 'Mazda Mazda3');
  assert.equal(find('ram 1500')[0], 'Ram 1500');
});

test('part of a longer model name is enough', () => {
  assert.equal(find('miata')[0], 'Mazda MX-5 Miata');
  assert.equal(find('lightning')[0], 'Ford F-150 Lightning');
  assert.equal(find('type r')[0], 'Honda Civic Type R');
  assert.equal(find('mach e')[0], 'Ford Mustang Mach-E');
  assert.ok(find('country').includes('Chrysler Town & Country'));
});

test('words in the wrong order still find the car', () => {
  assert.equal(find('civic honda')[0], 'Honda Civic');
  assert.equal(find('tacoma toyota')[0], 'Toyota Tacoma');
});

test('nicknames', () => {
  assert.equal(find('chevy silverado')[0], 'Chevrolet Silverado 1500');
  assert.ok(find('chevy').every((name) => name.startsWith('Chevrolet ')));
  assert.equal(find('vw golf')[0], 'Volkswagen Golf');
  assert.equal(find('bug')[0], 'Volkswagen Beetle');
  assert.equal(find('t-bird')[0], 'Ford Thunderbird');
  assert.equal(find('vette')[0], 'Chevrolet Corvette');
  assert.equal(find('dodge ram 1500')[0], 'Ram 1500');
  assert.equal(find('dodge ram')[0].startsWith('Ram '), true);
  assert.ok(find('benz').every((name) => name.startsWith('Mercedes-Benz ')));
});

test('trim numbers fall back to the model family', () => {
  assert.deepEqual(find('rx350'), ['Lexus RX']);
  assert.deepEqual(find('lexus is 300'), ['Lexus IS']);
  assert.deepEqual(find('c300'), ['Mercedes-Benz C-Class']);
  assert.deepEqual(find('328i'), ['BMW 3 Series']);
  assert.deepEqual(find('bmw 540i'), ['BMW 5 Series']);
});

test('other names people use', () => {
  assert.equal(find('trans am')[0], 'Pontiac Firebird');
  assert.equal(find('g wagon')[0], 'Mercedes-Benz G-Class');
  assert.equal(find('gwagon')[0], 'Mercedes-Benz G-Class');
  assert.deepEqual(find('718'), ['Porsche Boxster', 'Porsche Cayman']);
  assert.equal(find('evo')[0], 'Mitsubishi Lancer Evolution');
  assert.equal(find('sti')[0], 'Subaru WRX STI');
  assert.equal(find('town and country')[0], 'Chrysler Town & Country');
  assert.equal(find('ml350')[0], 'Mercedes-Benz M-Class');
  // A nickname never outranks a real model name that starts the same way.
  assert.equal(find('ca')[0], 'Volkswagen Cabrio');
});

test('extra words that are not in the name still find the car', () => {
  assert.deepEqual(find('civic si'), ['Honda Civic', 'Honda Civic Type R']);
  assert.equal(find('mustang gt')[0], 'Ford Mustang');
  assert.deepEqual(find('rav4 prime'), ['Toyota RAV4']);
  assert.deepEqual(find('gr supra'), ['Toyota Supra']);
  assert.deepEqual(find('wrangler unlimited'), ['Jeep Wrangler']);
  assert.deepEqual(find('toyota camry hybrid').slice(0, 1), ['Toyota Camry']);
  assert.deepEqual(find('golf gti').slice(0, 2), ['Volkswagen Golf', 'Volkswagen GTI']);
  // But a make with a model I don't have finds nothing, so the game can say so.
  assert.deepEqual(find('toyota tercel'), []);
});

test('a match never straddles the make and the model', () => {
  // "acuRA Mdx" and "raM 3500" contain these letters, but nobody means that.
  assert.ok(!find('ram').includes('Acura MDX'));
  assert.ok(!find('m3').includes('Ram 3500'));
});

test('typing a make lists that make first', () => {
  assert.deepEqual(find('ram').slice(0, 3), ['Ram 1500', 'Ram 2500', 'Ram 3500']);
  assert.equal(find('genesis')[0], 'Hyundai Genesis');
  assert.equal(find('genesis')[1], 'Genesis G70');
});

test('nothing typed, or nonsense, finds nothing', () => {
  assert.deepEqual(find(''), []);
  assert.deepEqual(find('   '), []);
  assert.deepEqual(find('---'), []);
  assert.deepEqual(find('zzzzqqq'), []);
  assert.deepEqual(find('flux capacitor 9000'), []);
});

test('every car can be found by typing its own name', () => {
  const { cars } = loadCars();
  for (const car of cars) {
    const byFullName = searchCars(cars, car.name);
    assert.equal(byFullName[0].id, car.id, `"${car.name}" should find itself first`);
    const byModel = searchCars(cars, car.model);
    assert.ok(
      byModel.some((found) => found.id === car.id),
      `"${car.model}" should find ${car.name}`,
    );
    // The exact model is always in the first group, even when two makes share a model name.
    const exactGroup = byModel.filter((found) => found.search.model === car.search.model);
    assert.deepEqual(byModel.slice(0, exactGroup.length).map((f) => f.id).sort(), exactGroup.map((f) => f.id).sort());
  }
});

test('search does not care about upper or lower case', () => {
  assert.deepEqual(find('CIVIC'), find('civic'));
  assert.deepEqual(find('ToYoTa'), find('toyota'));
});

test('ids are stable and built from make and model', () => {
  assert.equal(carId('Ford', 'F-150'), 'ford-f-150');
  assert.equal(carId('Mazda', 'MX-5 Miata'), 'mazda-mx-5-miata');
  assert.equal(carId('Chrysler', 'Town & Country'), 'chrysler-town-country');
  assert.equal(carId('Volkswagen', 'ID. Buzz'), 'volkswagen-id-buzz');
  assert.equal(carId('Volkswagen', 'ID.4'), 'volkswagen-id-4');
  assert.equal(carId('Land Rover', 'Range Rover Evoque'), 'land-rover-range-rover-evoque');
  assert.equal(carId('Mercedes-Benz', 'C-Class'), 'mercedes-benz-c-class');
});

test('exactMatches: what Enter can pick without asking', () => {
  const exact = (query) => names(exactMatches(loadCars().cars, query));
  assert.deepEqual(exact('camry'), ['Toyota Camry']);
  assert.deepEqual(exact('F150'), ['Ford F-150']);
  assert.deepEqual(exact('chevy camaro'), ['Chevrolet Camaro']);
  assert.deepEqual(exact('miata'), ['Mazda MX-5 Miata']);
  // Two cars answer to "718", so the player has to choose.
  assert.equal(exact('718').length, 2);
  assert.deepEqual(exact('cam'), []);
  assert.deepEqual(exact('  '), []);
});
