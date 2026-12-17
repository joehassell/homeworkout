// Exercise images: every move, yoga pose and the centering breath has its own
// square picture in img/exercises/ (made by scripts/images/, see its README).

const _imgFs = require('fs');
const _imgPath = require('path');
const _imgDir = _imgPath.join(__dirname, '..', '..', 'img', 'exercises');
const _imgMoves = [...DB, ...window.yoga.YOGA_DB, window.yoga.CENTERING];

describe('Exercise images', () => {
  it('every move names an image file that exists', () => {
    for (const m of _imgMoves) {
      assert(m.image, `${m.name} has no image`);
      assert(_imgFs.existsSync(_imgPath.join(_imgDir, m.image)), `${m.name}: ${m.image} missing`);
    }
  });

  it('no two different moves share an image, except Child\'s Pose in both databases', () => {
    const byImage = {};
    for (const m of _imgMoves) (byImage[m.image] = byImage[m.image] || new Set()).add(m.name);
    for (const [img, names] of Object.entries(byImage)) {
      assert(names.size === 1, `${img} is used by ${[...names].join(', ')}`);
    }
  });
});
