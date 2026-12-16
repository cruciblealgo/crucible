import assert from 'node:assert/strict';
import {
  createSampleTree,
  descendantIds,
  duplicateSubtree,
  equalizeGroup,
  insertNode,
  moveBeforeSibling,
  removeSubtree,
  reorderNode,
  searchMatches,
  setAllExpanded,
  toggleExpanded,
  updateNode,
  validateTree,
} from '../src/components/builder/node-prototype/model';
import { layoutTree } from '../src/components/builder/node-prototype/layout';

let sequence = 0;
const nextId = () => `test-${++sequence}`;

const initial = createSampleTree();
assert.equal(Object.keys(initial.nodes).length, 16);
assert.deepEqual(validateTree(initial), []);
assert.equal(layoutTree(initial, new Set(Object.keys(initial.nodes))).nodes.length, 16);

const edited = updateNode(initial, 'vti-70', { weight: 60 });
assert.equal(edited.nodes['vti-70'].weight, 60);
assert.equal(initial.nodes['vti-70'].weight, 70);
assert.equal(validateTree(edited).length, 1);

const equalized = equalizeGroup(edited, 'weight-vti');
assert.deepEqual(validateTree(equalized), []);
assert.equal(equalized.nodes['weight-vti'].mode, 'Specified');

const reordered = reorderNode(initial, 'vti-70', 1);
assert.deepEqual(reordered.nodes['weight-vti'].children, ['gld-30', 'vti-70']);
assert.equal(reorderNode(initial, 'vti-70', -1), initial);
assert.deepEqual(moveBeforeSibling(reordered, 'vti-70', 'gld-30').nodes['weight-vti'].children, ['vti-70', 'gld-30']);

const duplicated = duplicateSubtree(initial, 'if-vti', nextId);
assert.equal(Object.keys(duplicated.tree.nodes).length, 30);
assert.notEqual(duplicated.id, 'if-vti');
for (const node of Object.values(duplicated.tree.nodes)) {
  for (const childId of node.children) {
    assert.equal(duplicated.tree.nodes[childId].parentId, node.id);
  }
}

const removed = removeSubtree(duplicated.tree, duplicated.id);
assert.equal(Object.keys(removed.nodes).length, Object.keys(initial.nodes).length);
assert.deepEqual(removed, initial);

const inserted = insertNode(initial, 'weight-root', 'condition', nextId);
assert.equal(inserted.tree.nodes[inserted.id].children.length, 2);
assert.equal(descendantIds(inserted.tree, inserted.id).length, 5);
assert.equal(insertNode(initial, 'vti-70', 'condition', nextId).id, 'vti-70');

const collapsed = toggleExpanded(initial, 'if-vti');
const collapsedLayout = layoutTree(collapsed, new Set(Object.keys(collapsed.nodes)));
assert.equal(collapsedLayout.nodes.some((node) => node.id === 'vti-70'), false);
assert.equal(collapsedLayout.edges.some((edge) => edge.target === 'vti-70'), false);
assert.equal(Object.keys(setAllExpanded(initial, false).nodes).every((id) => !setAllExpanded(initial, false).nodes[id].expanded), true);

const vtiMatches = searchMatches(initial, 'VTI');
assert.equal(vtiMatches.has('if-vti'), true);
assert.equal(vtiMatches.has('gld-70'), false);
const filteredLayout = layoutTree(initial, vtiMatches);
assert.equal(filteredLayout.nodes.some((node) => node.id === 'gld-70'), false);
assert.equal(filteredLayout.edges.some((edge) => edge.target === 'gld-70'), false);
assert.equal(filteredLayout.nodes.every((node) => vtiMatches.has(node.id)), true);
assert.equal(searchMatches(initial, 'NO_SUCH_ASSET').size, 0);

console.log('PASS node canvas prototype: immutable edits, validation, insertion, duplication, deletion, reorder, collapse, filtered layout, and parent integrity.');
