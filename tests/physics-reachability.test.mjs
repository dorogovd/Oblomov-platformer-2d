import assert from 'node:assert/strict';
import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8'));
const source = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');

const GRID = 12;
const FLOOR = 470;
const PLAYER_WIDTH = 38;
const PLAYER_HEIGHT = 58;
const JUMP_SPEED = 625;
const GRAVITY = 1640;
const RUN_SPEED = 355;
const STEP = 1 / 120;
const MAX_FRAMES = 180;

function snapX(value) {
  return Math.round(value / GRID) * GRID;
}
function snapSize(value) {
  return Math.max(GRID, Math.round(value / GRID) * GRID);
}
function makeRuntimePlatforms(world, settings) {
  const platforms = world.platforms.map(platform => ({
    ...platform,
    x: snapX(platform.x),
    y: platform.y === FLOOR ? FLOOR : FLOOR + Math.round((platform.y - FLOOR) / GRID) * GRID,
    w: snapSize(platform.w),
    h: snapSize(platform.h)
  }));
  const floors = platforms.filter(platform => platform.y === FLOOR).sort((a, b) => a.x - b.x);
  for (let i = 0; i < floors.length - 1; i++) {
    const left = floors[i];
    const right = floors[i + 1];
    const adjustment = settings.gapDelta / 2;
    left.w = Math.max(96, snapSize(left.w - adjustment));
    right.x = snapX(right.x + adjustment);
  }
  return platforms;
}

// Discrete simulation follows the same order as the game loop:
// horizontal movement, gravity, vertical movement, then one-way platform landing.
function firstLanding(from, startX, direction, platforms, worldWidth) {
  let x = startX;
  let y = from.y - PLAYER_HEIGHT;
  let vy = -JUMP_SPEED;
  let oldBottom = y + PLAYER_HEIGHT;

  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    x = Math.max(0, Math.min(worldWidth - PLAYER_WIDTH, x + direction * RUN_SPEED * STEP));
    vy += GRAVITY * STEP;
    y += vy * STEP;
    const newBottom = y + PLAYER_HEIGHT;

    if (vy >= 0) {
      for (const platform of platforms) {
        const horizontal = x + PLAYER_WIDTH > platform.x + 3 &&
          x < platform.x + platform.w - 3;
        if (horizontal && oldBottom <= platform.y + 8 && newBottom >= platform.y) {
          return platform;
        }
      }
    }
    oldBottom = newBottom;
    if (y > 650) return null;
  }
  return null;
}

function buildReachability(world, settings) {
  const platforms = makeRuntimePlatforms(world, settings);
  const edges = new Map(platforms.map(platform => [platform, new Set()]));

  for (const from of platforms) {
    for (let startX = from.x; startX <= from.x + from.w - PLAYER_WIDTH; startX += GRID) {
      for (const direction of [-1, 1]) {
        const landing = firstLanding(from, startX, direction, platforms, world.width);
        if (landing && landing !== from) edges.get(from).add(landing);
      }
    }
  }

  const floors = platforms.filter(platform => platform.y === FLOOR).sort((a, b) => a.x - b.x);
  const start = floors.find(platform => platform.x <= 60 && platform.x + platform.w >= 60);
  const goal = floors.find(platform => platform.x <= world.goal && platform.x + platform.w >= world.goal);
  assert.ok(start, world.name + ': стартовая точка находится над полом');
  assert.ok(goal, world.name + ': цель находится над полом');

  function walk(seed, reverse = false) {
    const visited = new Set([seed]);
    const queue = [seed];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      for (const [candidate, targets] of edges) {
        const linked = reverse ? targets.has(current) : targets.has(candidate);
        if (!reverse && targets.has(candidate)) continue;
        if (reverse && !linked) continue;
        if (!reverse && candidate === current) continue;
        if (!reverse && !targets.has(candidate)) continue;
        if (reverse && visited.has(candidate)) continue;
        if (!reverse && visited.has(candidate)) continue;
        if (!reverse && !edges.get(current).has(candidate)) continue;
        visited.add(candidate);
        queue.push(candidate);
      }
    }
    return visited;
  }

  // Explicit BFS keeps directionality: reaching a branch and leaving it are separate checks.
  function bfs(seed, reverse = false) {
    const visited = new Set([seed]);
    const queue = [seed];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      if (reverse) {
        for (const [from, targets] of edges) {
          if (targets.has(current) && !visited.has(from)) {
            visited.add(from);
            queue.push(from);
          }
        }
      } else {
        for (const next of edges.get(current)) {
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }
    }
    return visited;
  }

  return { platforms, edges, start, goal, fromStart: bfs(start), toGoal: bfs(goal, true) };
}

for (const [difficultyId, settings] of Object.entries(data.difficulties)) {
  for (const world of data.levels) {
    const graph = buildReachability(world, settings);
    assert.ok(graph.fromStart.has(graph.goal), world.name + ': обязательный маршрут достижим на ' + difficultyId);
    assert.ok(graph.toGoal.has(graph.start), world.name + ': от цели существует обратная цепочка прыжков на ' + difficultyId);
    for (const platform of graph.platforms) {
      assert.ok(graph.fromStart.has(platform), world.name + ': платформа ' + platform.x + '/' + platform.y + ' достижима со старта на ' + difficultyId);
      assert.ok(graph.toGoal.has(platform), world.name + ': с платформы ' + platform.x + '/' + platform.y + ' можно продолжить к цели на ' + difficultyId);
    }
  }
}

// The two ravine routes in Oblomovka are not merely decorative: both must connect
// the approach to the far side of the ravine on every difficulty.
const garden = data.levels.find(world => world.kind === 'garden');
for (const [difficultyId, settings] of Object.entries(data.difficulties)) {
  const graph = buildReachability(garden, settings);
  const lowerBranch = graph.platforms.filter(platform =>
    platform.x >= 1176 && platform.x <= 1716 && platform.y >= 410);
  const upperBranch = graph.platforms.filter(platform =>
    platform.x >= 1176 && platform.x <= 1800 && platform.y < 410);
  assert.ok(lowerBranch.length >= 3, 'Нижняя ветка оврага содержит цепочку выступов');
  assert.ok(upperBranch.length >= 3, 'Верхняя ветка оврага содержит отдельную цепочку платформ');
  for (const platform of [...lowerBranch, ...upperBranch]) {
    assert.ok(graph.fromStart.has(platform), 'Обе ветки оврага достижимы со стороны подхода (' + difficultyId + ')');
    assert.ok(graph.toGoal.has(platform), 'Обе ветки оврага ведут к дальней стороне (' + difficultyId + ')');
  }
}

// City chores are optional, but each must be reachable from the continuous yard floor.
const city = data.levels.find(world => world.kind === 'city');
assert.equal(city.tasks.length, 3, 'В Выборгской стороне сохранены три утверждённых бытовых дела');
assert.equal(new Set(city.tasks.map(task => task.id)).size, city.tasks.length, 'У задач уникальные ID');
for (const task of city.tasks) {
  assert.ok(task.radius >= 72 && task.radius <= 100, task.id + ': радиус взаимодействия не требует пиксельной точности');
  assert.ok(city.platforms.some(platform =>
    platform.y === FLOOR &&
    task.x - task.radius >= platform.x + 18 &&
    task.x + task.radius <= platform.x + platform.w - 18
  ), task.id + ': зона взаимодействия целиком расположена на непрерывном полу');
}

// The final encounter must preserve the approved three-phase cycle and phase-specific vulnerability.
assert.match(source, /if \(boss\.phase === 1\)[\s\S]*?setBossPhase\(boss, 2\)/, 'Первая фаза переходит во вторую');
assert.match(source, /boss\.rollCycles >= 2[\s\S]*?setBossPhase\(boss, 3\)/, 'Вторая фаза требует двух циклов и открывает третью');
assert.match(source, /if \(boss\.phase === 3\)[\s\S]*?setBossPhase\(boss, 1\)/, 'Третья фаза возвращает бой к первой при истечении окна');
assert.match(source, /const clockRect = \{x:boss\.x \+ boss\.w\/2 - 88[\s\S]*?boss\.hp--/, 'Урон боссу засчитывается через попадание по открытым часам');
assert.match(source, /boss\.phase === 2[\s\S]*?rollHitbox/, 'Во второй фазе используется отдельный хитбокс рывка');

console.log('Physics reachability: all worlds, all difficulties and both ravine branches passed');
