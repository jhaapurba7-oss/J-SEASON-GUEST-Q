# QR Room Ordering: project standard

## Objective
A guest orders from the room, and the restaurant receives the right order, once.

## Flow
Scan room QR > Choose items > Place order > Restaurant beeps > Received or Reject

## Core rules
| Area | Rule |
| --- | --- |
| Room | The QR fixes the room. No PIN, so call the room if an order looks unusual |
| Price | The database calculates the total. A changed price asks the guest to check again |
| Once only | Resending the same order never creates a second one |
| Availability | No ordering when the restaurant screen is offline or an item is sold out |
| Limit | 3 unanswered orders per room, 20 of each item |
| Menu | A CSV upload is all or nothing, with a preview first |
| Access | Guests read the menu and order. Only listed staff see orders or change setup |
| Offline | Nothing is queued to send later. Phone the restaurant |

## Screens
| Device | Use |
| --- | --- |
| Android phone, iPhone | Guest ordering |
| Tablet | Guest ordering or restaurant screen |
| Laptop, desktop | Restaurant screen and setup (recommended) |

## Running it
- Daily: start the restaurant screen, keep it powered, awake and audible.
- Weekly: check sold-out items and prices.
- Monthly: export the `orders` table and keep a copy.
- If anything fails: take orders by phone and write them down.

## Ready to launch when
- [ ] A real Android phone and iPhone each complete an order
- [ ] The restaurant device beeps with the right room, items and total
- [ ] Internet off then on: no lost or duplicate order
- [ ] A menu CSV upload shows on an open guest phone
- [ ] Staff can answer orders and update the menu unaided
- [ ] A 3 to 5 room pilot for one week has no wrong or missed order
