import type { Guide } from '.'

export const EN: Guide = {
  start: {
    title: 'The first plan',
    parts: [
      'When it is opened for the first time, the program shows a sample shipment. «Show me around» in the menu explains the parts of the screen one after the other. Play with numbers and sizes: after every change the plan is made anew by itself.',
      { steps: [
        'Choose «Files» in the menu, then «New empty shipment».',
        'Press «From Excel» and choose your list, or paste rows that you copied in Excel onto the page. «Add item» lets you type goods in.',
        'Press «Choose vehicle» and pick yours.',
        'Read the plan under «Summary» and take the loading sheet with «Get report».',
      ] },
      'The F1 key opens this guide too, at the chapter about whatever you are looking at.',
    ],
  },
  goods: {
    title: 'The goods list',
    parts: [
      'The program reads .xlsx and .csv files, rows copied from Excel, and messages such as “3 pallets 80x120x145, 612 kg”. It recognises columns and units by itself; where it is wrong about a column, correct it at the head of that column. The next list of the same layout is read the way you chose.',
      'Where a weight stands beside a quantity and nothing says what it is the weight of, it is taken as that of one piece; if no piece could be that heavy, it is taken as the total of the row and divided. The window says which. It also names the sizes and weights of a message that it could not give to any goods: compare the list with the text before you load it.',
      'Tap a row in the list to see its details:',
      { list: [
        ['«How it may be turned»', '«Upright» turns a carton only on its own base, as arrows printed on it demand. «Any way» also lays it on its side, which often lets more cartons in.'],
        ['«Load on top»', 'How many kilograms one carton can carry on top. If you do not know, «Work out from the board» estimates it from the size and the kind of board. Without a value cartons count as stackable up to the roof.'],
        ['«Must stand on the floor»', 'For heavy pieces that must not stand on other goods.'],
      ] },
    ],
  },
  vehicle: {
    title: 'Vehicle and unloading order',
    parts: [
      '«Choose vehicle» offers trailers, containers, trucks and vans. Their sizes and weights are examples; enter the inside size, empty weight and axle limits of your own vehicle from its papers and data sheet.',
      'While «Count» is empty, the program uses as many vehicles as it needs. With a number it stays within it and tells you what is left over.',
      'For several unloading points press «Add stop» and choose the stop for every item. Stops stand in the order of unloading: what leaves first stands near the doors.',
    ],
  },
  rules: {
    title: 'Rules',
    parts: [
      { list: [
        ['«Allowance per carton»', 'Extra room for cartons that bulge when they are full. Even a small allowance can cost a whole row, so measure a few full cartons and enter the real difference. It counts for pallets too: 34 euro pallets go into a 13.6 m trailer with only 1 cm to spare, and with 10 mm per pallet 33 are left. Where a load fills the length with next to nothing to spare, the program says so beside the plan.'],
        ['«Supported part of the base»', 'How much of the base of a carton must rest on something. «All of it» gives the steadiest stacks and may fill the vehicle a little less.'],
        ['«Later stops never block earlier ones»', 'Without this rule a vehicle may fill up better, but at one stop you may have to take out goods for another.'],
        ['«Keep axle loads inside the limits»', 'Rather than overload an axle, the program loads less.'],
      ] },
    ],
  },
  plan: {
    title: 'Reading and changing the plan',
    parts: [
      '«Summary» shows the number of vehicles, how full they are and what they weigh, and why something is left over. «What still fits» tells you how many more pieces of each item would go in. With «Add» the blocks in the vehicle stay where they are.',
      'Drag the view in the middle to turn it, and zoom with the wheel or two fingers. The strip below is the loading order: move along it and the vehicle fills block by block.',
      '«Search longer» looks for another minute. A better plan comes on screen by itself.',
      '«Move by hand» lets you drag, turn and take out blocks. With «Done, let the planner place the rest» your blocks stay and the program arranges the others around them.',
    ],
  },
  balance: {
    title: 'Axle loads',
    parts: [
      'A vehicle can be within its total weight and still overload one axle. «Balance» shows the load on every axle at the start and after every stop, because the load shifts between the axles as goods leave.',
      'The limits come from the rules of the country and from the vehicle itself; the lower one counts.',
      'Some vehicles have less than 25% of their weight on the driven axles even when empty. There a load is only warned about when it takes the share lower still; «Balance» says so.',
      'With one or two heavy pieces aboard the advice names them: which one slides by how many centimetres, or which two change places.',
      { note: 'The result is as good as the sizes and weights you entered. Close to a limit, put the vehicle on a scale.' },
    ],
  },
  lashing: {
    title: 'How many straps it takes',
    parts: [
      '«Lashing» works out with the formulas of EN 12195-1 how many straps keep the goods in place in hard braking, in bends and when starting off. You say what the floor is like, how tight the straps are and which certificate the body has; a wrong floor changes the result a lot.',
      'Where many straps are needed, the same page shows how many of them anti-slip mats or a stronger pre-tension would save.',
      'The calculation is printed in the loading report too. Where straps alone are not enough, the report says so on its first page and names what is needed: a brace behind the goods, mats or a stronger body. To print the formulas as well, tick «Securing calculation with its formulas» in the report window.',
      'Every strap needs a pair of lashing points beside the goods. A short, heavy piece can have too few beside it although the vehicle has enough in all; the program then gives no number and proposes another way. In diagonal lashing no lashing carries more than a point holds: two at each corner are proposed where needed.',
      'If the outer frame of your trailer is perforated, choose «Perforated side frame» under «Lashing points»: each hole then counts for 2,000 daN at most and each metre of a side for 3 straps at most. The default is the rings (EN 12640), one strap to each point.',
      { note: 'The calculation does not replace the check by the person in charge of loading. Check the straps again soon after setting off, and at every break.' },
    ],
  },
  carton: {
    title: 'Changing the size of a carton',
    parts: [
      '«Carton» works out how many cartons go into the vehicle when the carton is made a few centimetres larger or smaller. You set the limits with «Largest change» and «Loss of room inside».',
      'See what a size does to your real load with «Try the new size in the plan». Before you decide, ask your carton maker about the strength of the new size and the cost of the tool.',
    ],
  },
  pallets: {
    title: 'Cartons on pallets',
    parts: [
      '«Build pallets» below the goods list stacks loose cartons on pallets. Choose the pallet, the greatest height and the overhang; the program shows how many pallets that makes and the layers of each.',
      'Once you accept, the pallets take the place of the cartons in the list. How each pallet is stacked stands in the report, in the Excel file and on the phone in the warehouse.',
      'If your pallets arrive finished, you do not need this: enter their size and weight in the list.',
      'The program puts goods of the type «Pallet» on the floor or on other pallets. Pallets stacked on one another stay below the height of the vehicle’s door; cartons laid on a pallet by hand may reach the ceiling.',
    ],
  },
  brake: {
    title: 'The braking test',
    parts: [
      '«Braking» puts your plan through hard braking, a bend or a start with a physics calculation and shows where goods without straps would go. It is an easy way to show a driver or a warehouse what straps are for.',
      { note: 'It is an animation: cartons are not crushed and straps do not break. The calculation under «Lashing» decides how many straps are needed.' },
    ],
  },
  papers: {
    title: 'Paper, phone, video, Excel',
    parts: [
      { list: [
        ['«Get report»', 'A PDF with the loading order, drawings to scale, axle loads and straps, a check list and room for signatures. It carries the name and logo of your firm; they also head the video, and the name stands in the Excel file.'],
        ['«Loading dock»', 'Shows the loading order on a phone, block by block, and reads it out if you like. The loader notes what is missing, and at the end there is a summary for the office.'],
        ['«Share»', 'Hands the plan on as a link, a code to scan or a file. The link holds the goods list as well; whoever has it can see it.'],
        ['«Loading video»', 'Records the loading order as a short video that can be sent as a message and plays on phones.'],
        ['«Export to Excel»', 'Writes goods, vehicles and loading order into worksheets.'],
      ] },
    ],
  },
  files: {
    title: 'Saved shipments and privacy',
    parts: [
      'Everything is worked out on this device; your lists and plans are not sent to any server. Shipments that you save under «Files» stay in this browser together with their plans.',
      { note: 'If the browser data is deleted, they are gone too; Safari deletes it by itself once you have not used the site for seven days. Keep important shipments on your disk with «Save to a file»; on another computer «Open from a file» brings them back.' },
    ],
  },
  questions: {
    title: 'Common questions',
    parts: [
      { list: [
        ['Why is the vehicle not completely full?', 'Mostly because a weight or axle limit is reached, because the load on top or the order of stops leaves gaps, or because the sizes do not suit the vehicle. Look under «Summary» how close the weight is to its limit.'],
        ['By hand we get more cartons in.', 'Check that the list holds the outside size and that «Allowance per carton» is zero. If a carton may lie on its side, choose «Any way». If cartons are squeezed in at your warehouse, enter the size they really have.'],
        ['Will the same list give another plan tomorrow?', 'It can, since the result depends on how long the search runs. Save the plan you like: a saved shipment opens with the same plan.'],
        ['The 3D view does not open.', 'Hardware acceleration may be switched off in the browser. The plan is shown as a flat drawing then; the calculation is the same.'],
      ] },
    ],
  },
  keys: {
    title: 'Keyboard',
    parts: [
      { list: [
        ['F1', 'Opens the guide.'],
        ['Ctrl Z, Ctrl Y', 'Undoes and does again.'],
        ['Ctrl V', 'Takes a list that was copied in Excel or in a message.'],
        ['Left and right arrow', 'One block back or forward while the loading strip has the focus.'],
        ['Alt', 'Switches off lining up while you move blocks by hand.'],
        ['Esc', 'Closes the open window.'],
      ] },
    ],
  },
}
