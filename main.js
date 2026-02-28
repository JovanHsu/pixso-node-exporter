// Node Exporter - 导出设计稿所有节点信息
// 递归遍历节点树，提取 id、name、type、文本内容等

pixso.showUI(__html__, { width: 480, height: 600 });

function extractNode(node, depth) {
  const info = {
    id: node.id,
    name: node.name,
    type: node.type,
    visible: node.visible,
    depth: depth
  };

  // 文本节点提取内容
  if (node.type === 'TEXT') {
    info.characters = node.characters || '';
  }

  // 提取子节点
  if (node.children && node.children.length > 0) {
    info.childCount = node.children.length;
    info.children = [];
    for (const child of node.children) {
      info.children.push(extractNode(child, depth + 1));
    }
  }

  return info;
}

function extractFlat(node, depth, results) {
  const info = {
    id: node.id,
    name: node.name,
    type: node.type,
    visible: node.visible,
    depth: depth
  };

  if (node.type === 'TEXT') {
    info.characters = node.characters || '';
  }

  if (node.children) {
    info.childCount = node.children.length;
  }

  // 提取交互/导线数据
  try {
    if (node.reactions && node.reactions.length > 0) {
      info.reactions = JSON.parse(JSON.stringify(node.reactions));
    }
  } catch(e) {}

  try {
    if (node.transitionNodeID) {
      info.transitionNodeID = node.transitionNodeID;
    }
  } catch(e) {}

  try {
    if (node.transitionDuration !== undefined && node.transitionDuration !== null) {
      info.transitionDuration = node.transitionDuration;
    }
  } catch(e) {}

  try {
    if (node.transitionEasing) {
      info.transitionEasing = JSON.parse(JSON.stringify(node.transitionEasing));
    }
  } catch(e) {}

  try {
    if (node.prototypeInteractions && node.prototypeInteractions.length > 0) {
      info.prototypeInteractions = JSON.parse(JSON.stringify(node.prototypeInteractions));
    }
  } catch(e) {}

  results.push(info);

  if (node.children) {
    for (const child of node.children) {
      extractFlat(child, depth + 1, results);
    }
  }
}

pixso.ui.onmessage = (msg) => {
  if (msg.type === 'export-current-page') {
    const page = pixso.currentPage;
    const results = [];
    for (const child of page.children) {
      extractFlat(child, 0, results);
    }
    pixso.ui.postMessage({
      type: 'export-result',
      mode: 'flat',
      pageName: page.name,
      totalNodes: results.length,
      data: results
    });
  }

  if (msg.type === 'export-selection') {
    const selection = pixso.currentPage.selection;
    if (!selection || selection.length === 0) {
      pixso.ui.postMessage({ type: 'error', message: '请先选中一个节点' });
      return;
    }
    const results = [];
    for (const node of selection) {
      extractFlat(node, 0, results);
    }
    pixso.ui.postMessage({
      type: 'export-result',
      mode: 'flat',
      pageName: pixso.currentPage.name,
      totalNodes: results.length,
      data: results
    });
  }

  if (msg.type === 'export-selection-tree') {
    const selection = pixso.currentPage.selection;
    if (!selection || selection.length === 0) {
      pixso.ui.postMessage({ type: 'error', message: '请先选中一个节点' });
      return;
    }
    const trees = [];
    for (const node of selection) {
      trees.push(extractNode(node, 0));
    }
    pixso.ui.postMessage({
      type: 'export-result',
      mode: 'tree',
      pageName: pixso.currentPage.name,
      totalNodes: trees.length,
      data: trees
    });
  }

  if (msg.type === 'search-text') {
    const keyword = msg.keyword;
    const results = [];
    const page = pixso.currentPage;

    function searchNode(node, parents) {
      if (node.type === 'TEXT' && node.characters) {
        if (node.characters.includes(keyword)) {
          results.push({
            id: node.id,
            name: node.name,
            characters: node.characters,
            parentId: node.parent ? node.parent.id : null,
            parentName: node.parent ? node.parent.name : null,
            path: parents.join(' > ')
          });
        }
      }
      if (node.children) {
        for (const child of node.children) {
          searchNode(child, [...parents, node.name]);
        }
      }
    }

    for (const child of page.children) {
      searchNode(child, [page.name]);
    }

    pixso.ui.postMessage({
      type: 'search-result',
      keyword: keyword,
      totalMatches: results.length,
      data: results
    });
  }

  if (msg.type === 'export-interactions') {
    const results = [];
    const page = pixso.currentPage;

    function extractInteractions(node, parents) {
      // 尝试读取 reactions（原型交互数据）
      const reactions = node.reactions || node.prototypeInteractions || [];
      if (reactions.length > 0) {
        const interactions = [];
        for (const r of reactions) {
          const interaction = {
            trigger: r.trigger ? r.trigger.type : null,
          };
          // action 可能包含跳转目标
          if (r.action) {
            interaction.actionType = r.action.type;
            interaction.destinationId = r.action.destinationId || null;
            interaction.navigation = r.action.navigation || null;
            interaction.transition = r.action.transition || null;
            interaction.url = r.action.url || null;
          }
          // actions 数组（某些版本）
          if (r.actions) {
            interaction.actions = r.actions.map(a => ({
              type: a.type,
              destinationId: a.destinationId || null,
              navigation: a.navigation || null,
              url: a.url || null
            }));
          }
          interactions.push(interaction);
        }
        results.push({
          id: node.id,
          name: node.name,
          type: node.type,
          path: parents.join(' > '),
          interactions: interactions
        });
      }

      // 也尝试读取其他可能的交互属性
      const keys = ['reactions', 'prototypeInteractions', 'transitionNodeID',
                     'transitionDuration', 'transitionEasing', 'overflowDirection'];
      const extras = {};
      for (const key of keys) {
        try {
          if (node[key] !== undefined && node[key] !== null) {
            extras[key] = JSON.parse(JSON.stringify(node[key]));
          }
        } catch(e) {}
      }
      if (Object.keys(extras).length > 0 && !results.find(r => r.id === node.id)) {
        results.push({
          id: node.id,
          name: node.name,
          type: node.type,
          path: parents.join(' > '),
          extras: extras
        });
      }

      if (node.children) {
        for (const child of node.children) {
          extractInteractions(child, [...parents, node.name]);
        }
      }
    }

    // 如果有选中节点，从选中节点开始；否则遍历整个页面
    const roots = (pixso.currentPage.selection && pixso.currentPage.selection.length > 0)
      ? pixso.currentPage.selection
      : page.children;

    for (const root of roots) {
      extractInteractions(root, [page.name]);
    }

    pixso.ui.postMessage({
      type: 'interaction-result',
      totalNodes: results.length,
      pageName: page.name,
      data: results
    });
  }

  if (msg.type === 'probe-node-props') {
    // 探测选中节点的所有可枚举属性，帮助发现交互相关字段
    const selection = pixso.currentPage.selection;
    if (!selection || selection.length === 0) {
      pixso.ui.postMessage({ type: 'error', message: '请先选中一个节点' });
      return;
    }
    const node = selection[0];
    const props = {};
    for (const key in node) {
      try {
        const val = node[key];
        if (typeof val === 'function') {
          props[key] = '[function]';
        } else if (val === null || val === undefined) {
          props[key] = val;
        } else if (typeof val === 'object') {
          props[key] = JSON.parse(JSON.stringify(val));
        } else {
          props[key] = val;
        }
      } catch(e) {
        props[key] = '[error: ' + e.message + ']';
      }
    }
    pixso.ui.postMessage({
      type: 'probe-result',
      nodeId: node.id,
      nodeName: node.name,
      nodeType: node.type,
      props: props
    });
  }

  if (msg.type === 'close') {
    pixso.closePlugin();
  }
};
