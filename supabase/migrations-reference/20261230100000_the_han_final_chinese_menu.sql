-- The Han Hotel final Chinese menu from the approved 2-page menu PDF.
-- Prices are stored in paisa (NPR * 100); printed prices include 13% VAT.
-- Use the existing catalogue save routine to retain audit history and avoid
-- assuming a partial unique index exists on item_code. Safe to re-run.
begin;
do $menu$
declare
  r record;
  v_id integer;
begin
  for r in
    select * from (values
    ('Cold Appetisers · 凉菜','Soy-Braised Beef Shank 酱牛肉',108000,'HAN001',1),
    ('Cold Appetisers · 凉菜','Sliced Pork with Garlic Sauce 蒜泥白肉',108000,'HAN002',2),
    ('Cold Appetisers · 凉菜','Pork Ear in Chili Oil 红油猪耳',108000,'HAN003',3),
    ('Cold Appetisers · 凉菜','Cucumber Salad 凉拌黄瓜',48000,'HAN004',4),
    ('Lamb · 羊肉','Hand-Grabbed Lamb 手抓羊肉',198000,'HAN005',1),
    ('Lamb · 羊肉','Dry Pot Lamb 干锅羊肉',358000,'HAN006',2),
    ('Lamb · 羊肉','Braised Lamb in Red Sauce 红焖羊肉',258000,'HAN007',3),
    ('Lamb · 羊肉','Cumin Lamb 孜然羊肉',258000,'HAN008',4),
    ('Pork · 猪肉','Braised Pork Trotters 红烧猪蹄',168000,'HAN009',1),
    ('Pork · 猪肉','Salt and Pepper Pork Trotters 椒盐猪蹄',168000,'HAN010',2),
    ('Pork · 猪肉','Stir-Fried Pork 小炒肉',108000,'HAN011',3),
    ('Pork · 猪肉','Twice-Cooked Pork 回锅肉',108000,'HAN012',4),
    ('Pork · 猪肉','Braised Pork Ribs 红烧排骨',158000,'HAN013',5),
    ('Pork · 猪肉','Mint Pork Ribs 薄荷排骨',158000,'HAN014',6),
    ('Beef · 牛肉','Stir-Fried Beef 小炒牛肉',108000,'HAN015',1),
    ('Beef · 牛肉','Stir-Fried Beef Tripe 爆炒牛百叶',128000,'HAN016',2),
    ('Poultry & Fish · 禽类与鱼','Free-Range Chicken with Ham 火腿跑山鸡',358000,'HAN017',1),
    ('Poultry & Fish · 禽类与鱼','Dry Pot Chicken 干锅鸡',358000,'HAN018',2),
    ('Poultry & Fish · 禽类与鱼','Hot and Sour Fish 酸辣鱼',188000,'HAN019',3),
    ('Poultry & Fish · 禽类与鱼','Crucian Carp with Pickled Chili 泡椒鲫鱼',188000,'HAN020',4),
    ('Vegetables · 时蔬','Stir-Fried Chinese Cabbage 清炒大白菜',48000,'HAN021',1),
    ('Vegetables · 时蔬','Lettuce with Oyster Sauce 蚝油生菜',48000,'HAN022',2),
    ('Vegetables · 时蔬','Shredded Cabbage 手撕包菜',68000,'HAN023',3),
    ('Vegetables · 时蔬','Yu Xiang Eggplant 鱼香茄子',68000,'HAN024',4),
    ('Vegetables · 时蔬','Dry Pot Cauliflower 干锅花菜',88000,'HAN025',5),
    ('Vegetables · 时蔬','Hot and Sour Shredded Potatoes 酸辣土豆丝',48000,'HAN026',6),
    ('Soups · 汤类','Pork Rib Soup with Winter Melon 冬瓜排骨汤',118000,'HAN027',1),
    ('Soups · 汤类','Crucian Carp and Tofu Soup 鲫鱼豆腐汤',138000,'HAN028',2),
    ('Soups · 汤类','Chicken Soup with Cordyceps Flower 虫草花鸡汤',198000,'HAN029',3),
    ('Soups · 汤类','Tomato and Egg Soup 番茄鸡蛋汤',68000,'HAN030',4)
    ) as menu(category,name,price_paisa,item_code,display_order)
  loop
    select id into v_id from public.items where item_code=r.item_code order by id limit 1;
    if v_id is null then
      select id into v_id from public.items
      where lower(category)=lower(r.category) and lower(name)=lower(r.name)
      order by id limit 1;
    end if;
    perform public.save_menu_item_core(
      v_id,r.category,r.name,r.price_paisa,true,r.item_code,'PORTION','',null,
      '{}'::text[],'{}'::text[],r.display_order,false,null
    );
  end loop;

  update public.items
  set is_listed=false,available=false,archived_at=coalesce(archived_at,now())
  where is_listed
    and coalesce(item_code,'') <> all(array[
      'HAN001','HAN002','HAN003','HAN004','HAN005','HAN006','HAN007','HAN008','HAN009','HAN010',
      'HAN011','HAN012','HAN013','HAN014','HAN015','HAN016','HAN017','HAN018','HAN019','HAN020',
      'HAN021','HAN022','HAN023','HAN024','HAN025','HAN026','HAN027','HAN028','HAN029','HAN030'
    ]::text[]);
end
$menu$;
commit;
