/* menus.js - the menu tree. All wording is the original's, from 123.RI; the
 * harness checks every item against that file. An item with no command (no m,
 * x or quit) is shown but reports that it is not available. */
(function (g) {
  'use strict';
  const I = (n, d, x, arg) => ({ n, d, x, arg });
  const M = (n, d, m, more) => ({ n, d, m, ...more });
  const Q = (d, how) => ({ n: 'Quit', d: d || 'Return to READY mode', quit: how || 'ready' });
  const up = d => Q(d || 'Return to previous menu', 'up');
  const YN = (no, yes, x, a, b) => [I('No', no, x, a), I('Yes', yes, x, b)];

  const F = (to, code, dec) => ['format', { to, code, dec }];
  const formats = to => [
    I('Fixed', 'Fixed number of decimal places (x.xx)', ...F(to, 0x00, true)), I('Sci', 'Exponential format (x.xxE+xx)', ...F(to, 0x10, true)),
    I('Currency', 'Currency format ($x,xxx.xx)', ...F(to, 0x20, true)), I(',', 'Comma format (x,xxx.xx)', ...F(to, 0x40, true)),
    I('General', 'Standard format (x.xx or x.xxExx)', ...F(to, 0x71)), I('+/-', 'Horizontal bar graph format (+++ or ---)', ...F(to, 0x70)),
    I('Percent', 'Percent format (x.xx%)', ...F(to, 0x30, true)),
    M('Date', 'Date and time formats', [
      I('1 (DD-MMM-YY)', 'Lotus standard long form', ...F(to, 0x72)), I('2 (DD-MMM)', 'Lotus standard short form', ...F(to, 0x73)), I('3 (MMM-YY)', 'Lotus standard short form', ...F(to, 0x74)),
      I("4 (Long Intn'l)", 'Currently configured: MM/DD/YY', ...F(to, 0x79)), I("5 (Short Intn'l)", 'Currently configured: MM/DD', ...F(to, 0x7a)),
      M('Time', 'Time formats', [
        I('1 (HH:MM:SS AM/PM)', 'Lotus standard long form', ...F(to, 0x77)), I('2 (HH:MM AM/PM)', 'Lotus standard short form', ...F(to, 0x78)),
        I("3 (Long Intn'l)", 'Currently configured: HH:MM:SS (24 hour)', ...F(to, 0x7b)), I("4 (Short Intn'l)", 'Currently configured: HH:MM (24 hour)', ...F(to, 0x7c))])]),
    I('Text', 'Display formula instead of value', ...F(to, 0x75)), I('Hidden', 'Do not display cell contents', ...F(to, 0x76))
  ];
  const aligns = x => [I('Left', 'Left-align labels in cells', x, "'"), I('Right', 'Right-align labels in cells', x, '"'), I('Center', 'Center labels in cells', x, '^')];

  const worksheet = M('Worksheet', null, [
    M('Global', null, [
      M('Format', null, formats('global')), M('Label-Prefix', 'Set global label alignment', aligns('globalPrefix')),
      I('Column-Width', 'Set global column width', 'globalWidth'),
      M('Recalculation', null, [
        I('Natural', 'Recalculate in natural order', 'order', 'Natural'), I('Columnwise', 'Recalculate column by column', 'order', 'Columnwise'), I('Rowwise', 'Recalculate row by row', 'order', 'Rowwise'),
        I('Automatic', 'Recalculate every time entries change', 'manual', false), I('Manual', 'Press F9 (CALC) to recalculate formulas', 'manual', true), I('Iteration', 'Specify number of recalculation passes', 'iterations')]),
      M('Protection', 'Turn worksheet protection on or off', [I('Enable', 'Turn worksheet protection on', 'protection', true), I('Disable', 'Turn worksheet protection off', 'protection', false)]),
      M('Default', null, [
        I('Printer', 'Specify printer interface and default settings'), I('Directory', 'Specify default directory', 'directory'), I('Status', 'Display all default settings', 'status'), I('Update', 'Save default settings in configuration file'),
        M('Other', null, [
          M('International', null, [
            I('Punctuation', 'Specify numeric punctuation'), I('Currency', 'Specify currency sign'), I('Date', 'Specify date formats D4 and D5'), I('Time', 'Specify time formats D8 and D9'),
            M('Negative', 'Specify display of negative numbers in , (Comma) and Currency formats', [I('Parentheses', 'Display parentheses around negative numbers', 'negative', false), I('Sign', 'Display minus sign in front of negative numbers', 'negative', true)]), up('Return to /Worksheet Global Default menu')]),
          I('Help', 'Select Help access method'),
          M('Clock', null, [I('Standard', 'Use Lotus standard date and time: DD-MMM-YY  HH:MM AM/PM', 'clock', 'Standard'), I('International', 'Use current International settings for date (D4) and time (D9)'), I('None', 'Hide date-and-time indicator', 'clock', 'None'), I('Clock', 'Display the date-and-time indicator', 'clock', 'Standard'), I('Filename', 'Display current file name instead of date-and-time indicator', 'clock', 'Filename')]),
          M('Undo', 'Turn undo feature on or off', [I('Enable', 'Turn undo on', 'undoSwitch', true), I('Disable', 'Turn undo off', 'undoSwitch', false)]),
          M('Beep', 'Determine if computer bell will sound when error occurs', [I('Yes', 'Computer bell will sound when an error occurs', 'beepSwitch', true), I('No', 'Computer bell will not sound when an error occurs', 'beepSwitch', false)]),
          I('Add-In', 'Specify add-ins to be loaded automatically whenever you start 1-2-3'), I('Expanded-Memory', 'Specify how worksheet data is stored in expanded memory')]),
        M('Autoexec', 'Run autoexecute macros when files are retrieved', [I('Yes', 'Run autoexecute macro when file is retrieved', 'autoexecSwitch', true), I('No', 'Do not run autoexecute macro when file is retrieved', 'autoexecSwitch', false)]), Q()], { sticky: true }),
      M('Zero', 'Change the way cells with a value of zero appear on the screen', [I('No', 'Display zero values', 'zero', null), I('Yes', 'Display blanks for zero values', 'zero', ''), I('Label', 'Replace zeros with a specified label', 'zeroLabel')])]),
    M('Insert', 'Insert blank column(s) or row(s)', [I('Column', 'Insert one or more blank columns to the left of the cell pointer', 'insert', 'c'), I('Row', 'Insert one or more blank rows above the cell pointer', 'insert', 'r')]),
    M('Delete', 'Delete entire column(s) or row(s)', [I('Column', 'Delete one or more columns', 'remove', 'c'), I('Row', 'Delete one or more rows', 'remove', 'r')]),
    M('Column', null, [
      I('Set-Width', 'Specify width for current column', 'colWidth'), I('Reset-Width', 'Return current column to global column width', 'colReset'), I('Hide', 'Hide a range of columns', 'colHide'), I('Display', 'Display a range of hidden columns', 'colShow'),
      M('Column-Range', 'Change the width of a range of columns', [I('Set-Width', 'Specify the width of a range of columns', 'colRangeWidth'), I('Reset-Width', 'Return a range of columns to global column width', 'colRangeReset')])]),
    M('Erase', 'Erase the entire worksheet from memory', YN('Do not erase the worksheet; return to READY mode', 'Erase the entire worksheet from memory', 'eraseSheet', false, true)),
    M('Titles', 'Set horizontal or vertical titles', [
      I('Both', 'Freeze all rows and columns above and to the left of the cell pointer', 'titles', 'both'), I('Horizontal', 'Freeze all rows above the cell pointer', 'titles', 'rows'), I('Vertical', 'Freeze all columns to the left of the cell pointer', 'titles', 'cols'), I('Clear', 'Unfreeze all title columns and rows', 'titles', null)]),
    M('Window', 'Set split screen and synchronized scrolling', [
      I('Horizontal', 'Split the screen horizontally at the current row'), I('Vertical', 'Split the screen vertically at the current column'), I('Sync', 'Synchronize scrolling in windows'), I('Unsync', 'Scroll windows independently'), I('Clear', 'Return to full-screen display')]),
    I('Status', 'Display worksheet settings', 'status'), I('Page', 'Insert a row containing a page-break symbol above the cell pointer', 'pageBreak'),
    M('Learn', 'Record keystrokes in the worksheet', [
      I('Range', 'Specify a learn range in which to store keystrokes', 'learnRange'), I('Cancel', 'Cancel the currently specified learn range', 'learnCancel'), I('Erase', 'Erase the contents of the learn range', 'learnErase')])]);

  const range = M('Range', null, [
    M('Format', null, [...formats('range'), I('Reset', 'Return specified cells to global cell format', ...F('range', 0x7f))]),
    M('Label', 'Select alignment for a label or range of labels', aligns('align')), I('Erase', 'Erase a cell or range of cells', 'erase'),
    M('Name', null, [
      I('Create', 'Create or modify a range name', 'nameCreate'), I('Delete', 'Delete a range name', 'nameDelete'),
      M('Labels', 'Create range names from a range of labels', [I('Right', 'Each label in range names cell to its right', 'nameLabels', [1, 0]), I('Down', 'Each label in range names cell below it', 'nameLabels', [0, 1]), I('Left', 'Each label in range names cell to its left', 'nameLabels', [-1, 0]), I('Up', 'Each label in range names cell above it', 'nameLabels', [0, -1])]),
      I('Reset', 'Delete all range names', 'nameReset'), I('Table', 'Create a table of range names', 'nameTable')]),
    I('Justify', 'Adjust a column of labels to a specified width', 'justify'), I('Prot', 'Prevent changes to a range if global protection is on', 'protect', true), I('Unprot', 'Allow change to a range when global protection is on', 'protect', false),
    I('Input', 'Restrict data entry to unprotected cells'), I('Value', 'Copy a range, converting formulas to values', 'value'), I('Trans', 'Copy a range, switching columns and rows', 'transpose'), I('Search', 'Find or replace a specified string in a range', 'search')]);

  const combine = how => [I('Entire-File', 'Incorporate entire file into worksheet', 'combine', { how }), I('Named/Specified-Range', 'Incorporate a range from a file into the worksheet', 'combine', { how, part: true })];
  const file = M('File', null, [
    I('Retrieve', 'Erase the current worksheet from memory and display the selected worksheet', 'retrieve'), I('Save', 'Store the entire worksheet in a worksheet file', 'save'),
    M('Combine', 'Incorporate all or part of a worksheet file into the current worksheet', [M('Copy', 'Copy data from a file on disk to the worksheet', combine('copy')), M('Add', 'Add values from a file on disk to values in the worksheet', combine('add')), M('Subtract', 'Subtract values from a file on disk from values in the worksheet', combine('subtract'))]),
    M('Xtract', 'Save a specified range in a worksheet file', [I('Formulas', 'Save data including formulas', 'xtract', false), I('Values', 'Save current values and labels', 'xtract', true)]),
    M('Erase', 'Erase a file from disk', [I('Worksheet', 'Erase a worksheet file', 'eraseFile', 'WK1'), I('Print', 'Erase a print file', 'eraseFile', 'PRN'), I('Graph', 'Erase a graph file', 'eraseFile', 'PIC'), I('Other', 'Erase any file', 'eraseFile', '')]),
    M('List', 'Display the names of files in the current directory', [I('Worksheet', 'List worksheet files', 'listFiles', 'WK1'), I('Print', 'List print files', 'listFiles', 'PRN'), I('Graph', 'List graph files', 'listFiles', 'PIC'), I('Other', 'List all files', 'listFiles', ''), I('Linked', 'List all files linked to worksheet', 'listLinked')]),
    M('Import', 'Read text or numbers from a text file into the worksheet', [I('Text', 'Import each line of data as a single label', 'importText', false), I('Numbers', 'Import numbers and quoted text into separate columns', 'importText', true)]),
    I('Directory', 'Display and/or change the current directory', 'directory'),
    M('Admin', null, [I('Reservation', "Get or release the current file's reservation"), I('Table', 'Enter a table of file information in the worksheet'), I('Link-Refresh', 'Update linked cells', 'linkRefresh')])]);

  const printMenu = M('Printer', 'Send print output directly to a printer', [
    I('Range', 'Specify a range to print', 'printRange'), I('Line', 'Advance paper one line', 'printLine'), I('Page', 'Advance paper to top of next page', 'printPage'),
    M('Options', null, [
      I('Header', 'Create a header', 'printText', ['header', 'Enter header: ']), I('Footer', 'Create a footer', 'printText', ['footer', 'Enter footer: ']),
      M('Margins', null, [I('Left', 'Set left margin', 'printNum', ['left', 'Enter left margin (0..240): ', 0, 240, 'Illegal left margin']), I('Right', 'Set right margin', 'printNum', ['right', 'Enter right margin (0..240): ', 0, 240, 'Illegal right margin']), I('Top', 'Set top margin', 'printNum', ['top', 'Enter top margin (0..32): ', 0, 32, 'Illegal top margin']), I('Bottom', 'Set bottom margin', 'printNum', ['bottom', 'Enter bottom margin (0..32): ', 0, 32, 'Illegal bottom margin']), I('None', 'Clear all margin settings', 'printNoMargins')]),
      M('Borders', 'Print border columns and/or rows', [I('Columns', 'Print border columns to the left of each print range', 'printBorder', 'cols'), I('Rows', 'Print border rows above each print range', 'printBorder', 'rows')]),
      I('Setup', 'Enter printer setup string', 'printText', ['setup', 'Enter setup string: ']), I('Pg-Length', 'Specify number of lines per page', 'printNum', ['len', 'Enter lines per page (1..100): ', 1, 100, 'Illegal page length']),
      M('Other', null, [I('As-Displayed', 'Print range as displayed', 'printSet', ['formulas', false]), I('Cell-Formulas', 'List entries, one per line', 'printSet', ['formulas', true]), I('Formatted', 'Print headers, footers, and page breaks', 'printSet', ['plain', false]), I('Unformatted', 'Do not print headers, footers, and page breaks', 'printSet', ['plain', true])]),
      up()], { sticky: true }),
    M('Clear', null, [I('All', 'Return all print settings to defaults', 'printClear', 'all'), I('Range', 'Clear current print range', 'printClear', 'range'), I('Borders', 'Clear border column and row ranges', 'printClear', 'borders'), I('Format', 'Return margins, page length, and setup string to defaults', 'printClear', 'format')]),
    I('Align', 'Reset to top of page (after adjusting paper)', 'printAlign'), I('Go', 'Print the specified range', 'printGo'), Q()], { sticky: true, enter() { g.Commands.printer.call(this, this.printTo || 'printer'); this.printTo = null; } });
  const print = M('Print', 'Print a range on a printer or to a print file', [printMenu, I('File', 'Send print output to a text file', 'printFile'), I('Encoded', 'Send print output to an encoded file'), I('Background', 'Send print output to an encoded file and then print it in the background')]);

  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'], six = f => ORD.map((o, i) => f('ABCDEF'[i], o));
  const scale = axis => [I('Automatic', 'Scale automatically based on data ranges', 'graphScale', [axis, 'auto']), I('Manual', 'Scale according to specified lower and upper limits', 'graphScale', [axis, 'manual']), I('Lower', 'Specify lower scale limit', 'graphLimit', [axis, 'lo', 'Enter lower limit: ']), I('Upper', 'Specify upper scale limit', 'graphLimit', [axis, 'hi', 'Enter upper limit: ']), I('Format', 'Select cell format for scale numbers'), I('Indicator', 'Display or hide scale indicator'), up()];
  const lines = k => [I('Lines', 'Connect data points with lines', 'graphLines', [k, 'L']), I('Symbols', 'Display a symbol at each data point', 'graphLines', [k, 'S']), I('Both', 'Display a symbol at each data point and connect data points with lines', 'graphLines', [k, 'LS']), I('Neither', 'Display neither symbols nor lines', 'graphLines', [k, '']), I('Area', 'Fill area under lines in line graphs')];
  const T = (n, d, t) => I(n, d, 'graphType', t);
  const graph = M('Graph', null, [
    M('Type', null, [T('Line', 'Line graph', 'line'), T('Bar', 'Bar graph', 'bar'), T('XY', 'XY graph', 'xy'), T('Stack-Bar', 'Stacked bar graph', 'stack'), T('Pie', 'Pie chart', 'pie'), T('HLCO', 'High-Low-Close-Open graph', 'hlco'), T('Mixed', 'Combined bar and line graph', 'mixed'),
      M('Features', null, [I('Vertical', 'Draw the graph vertically'), I('Horizontal', 'Draw the graph horizontally'), I('Stacked', 'Stack the data ranges'), I('Frame', null), M('3D-Effect', 'Create 3-D effect for graph', YN('Do not create 3-D effect in graph', 'Create 3-D effect in graph', 'graph3d', false, true)), up('Return to /Graph menu')])]),
    I('X', 'Set X data range', 'graphRange', ['X', 'Enter x-axis range: ']), ...six((k, o) => I(k, 'Set ' + o + ' data range', 'graphRange', [k, 'Enter ' + o + ' data range: '])),
    M('Reset', null, [I('Graph', 'Clear all current graph settings', 'graphReset', 'all'), I('X', 'Clear X data range', 'graphReset', 'X'), ...six((k, o) => I(k, 'Clear ' + o + ' data range', 'graphReset', k)), I('Ranges', 'Clear A-F, X, and group ranges', 'graphReset', 'ranges'), I('Options', 'Cancel all /Graph Options settings', 'graphReset', 'options'), up()], { sticky: true }),
    I('View', 'View the current graph', 'view'), I('Save', 'Save the current graph in a file for printing'),
    M('Options', null, [
      M('Legend', 'Create legends for data ranges', [...six((k, o) => I(k, 'Assign legend for ' + o + ' data range', 'graphText', ['legend', k, 'Enter legend for ' + o + ' data range: '])), I('Range', 'Specify the range that contains legends for all data ranges', 'graphLegends')]),
      M('Format', 'Draw lines or symbols in line, XY or mixed type graphs', [M('Graph', 'Set format for all ranges', lines('*')), ...six((k, o) => M(k, 'Set format for ' + o + ' data range', lines(k))), up()]),
      M('Titles', 'Add graph titles or axis titles to graph', [I('First', 'Assign first line of graph title', 'graphText', ['titles', 'first', 'Enter first line of graph title: ']), I('Second', 'Assign second line of graph title', 'graphText', ['titles', 'second', 'Enter second line of graph title: ']), I('X-Axis', 'Assign x-axis title', 'graphText', ['titles', 'x', 'Enter x-axis title: ']), I('Y-Axis', 'Assign y-axis title', 'graphText', ['titles', 'y', 'Enter y-axis title: '])]),
      M('Grid', 'Set horizontal and/or vertical grid lines', [I('Horizontal', 'Draw grid lines across the graph', 'graphGrid', 'h'), I('Vertical', 'Draw grid lines up the graph', 'graphGrid', 'v'), I('Both', 'Draw grid lines both across and up the graph', 'graphGrid', 'hv'), I('Clear', 'Clear all grid lines', 'graphGrid', '')]),
      M('Scale', 'Select scaling options', [M('Y-Scale', 'Set y-axis scaling', scale('y'), { sticky: true }), M('X-Scale', 'Set x-axis scaling', scale('x'), { sticky: true }), I('Skip', 'Display every nth cell in X range', 'graphSkip')]),
      I('Color', 'Display graph in color', 'graphColor', true), I('B&W', 'Display graph in black and white', 'graphColor', false), I('Data-Labels', 'Label data points in a data range'), up()], { sticky: true }),
    M('Name', null, [I('Use', 'Make a named graph current', 'graphUse'), I('Create', 'Name the current graph', 'graphCreate'), I('Delete', 'Delete a named graph', 'graphDelete'), I('Reset', 'Delete all named graphs', 'graphForget'), I('Table', 'Create a table of named graphs')]),
    I('Group', 'Set all data ranges at once', 'graphGroup'), Q()], { sticky: true });

  const data = M('Data', null, [
    I('Fill', 'Fill a range with a sequence of values', 'fill'),
    M('Table', 'Create a table of values', [I('1', 'One input cell, one or more dependent formulas', 'table', 1), I('2', 'Two input cells, one dependent formula', 'table', 2), I('Reset', 'Clear table ranges and input cells for all data tables', 'tableReset')]),
    M('Sort', 'Sort database records', [I('Data-Range', 'Select records to be sorted', 'sortRange'), I('Primary-Key', 'Specify primary order for records', 'sortKey', ['key1', 'Primary sort key: ']), I('Secondary-Key', 'Specify order for records with same primary key', 'sortKey', ['key2', 'Secondary sort key: ']), I('Reset', 'Clear data range and sort keys', 'sortReset'), I('Go', 'Sort data and return to READY mode', 'sortGo'), Q()], { sticky: true }),
    M('Query', 'Find all records that satisfy given criteria', [
      I('Input', 'Specify range that contains records to search', 'queryRange', ['input', 'Enter input range: ']), I('Criteria', 'Specify the range that contains criteria', 'queryRange', ['criteria', 'Enter criteria range: ']), I('Output', 'Specify the range to which extracted records are copied', 'queryRange', ['output', 'Enter output range: ']),
      I('Find', 'Highlight each record that matches criteria', 'queryFind'), I('Extract', 'Copy all records that match criteria to output range', 'queryExtract'), I('Unique', 'Copy records that match criteria to output range, eliminating duplicates', 'queryUnique'),
      M('Delete', 'Delete all records that match criteria', [I('Cancel', 'Do not delete any records; return to previous menu', 'nothing'), I('Delete', 'Delete records and close up spaces in input range', 'queryDelete')]), I('Reset', 'Clear input, criteria, and output ranges', 'queryReset'), Q()], { sticky: true }),
    I('Distribution', 'Calculate frequency distribution of the values in a range', 'distribution'),
    M('Matrix', 'Multiply and invert matrices', [I('Invert', 'Create the inverse of a matrix', 'matInvert'), I('Multiply', 'Multiply two ranges as matrices', 'matMultiply')]),
    M('Regression', 'Calculate linear regression', [
      I('X-Range', 'Specify independent variables (X range)', 'regRange', ['x', 'Enter independent variables, or X range: ']), I('Y-Range', 'Specify dependent variable (Y range)', 'regRange', ['y', 'Enter dependent variable, or Y range: ']), I('Output-Range', 'Specify the output range', 'regRange', ['out', 'Enter output range: ']),
      M('Intercept', null, [I('Compute', 'Calculate the y-axis intercept automatically', 'regZero', false), I('Zero', 'Use zero as the y-axis intercept', 'regZero', true)]), I('Reset', 'Clear the X range, Y range, output range, and reset Intercept to Compute', 'regReset'), I('Go', 'Calculate a data regression on specified ranges', 'regGo'), Q()], { sticky: true }),
    I('Parse', 'Convert a column of long labels into a range of labels or numbers')]);

  const main = { m: [worksheet, range, I('Copy', 'Copy a cell or range of cells', 'copy'), I('Move', 'Move a cell or range of cells', 'move'), file, print, graph, data,
    I('System', 'Leave 1-2-3 temporarily and use operating system'), I('Add-In', 'Load, activate, or remove 1-2-3 add-in programs'),
    M('Quit', 'End the 1-2-3 session', YN('Do not end 1-2-3 session; return to READY mode', 'End 1-2-3 session (Remember to save your worksheet first)', 'quit', false, true))] };
  g.Menus = { main, printMenu };
})(window);
