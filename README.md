Implementa la lógica para personalizar el inventario de Bloxd.io a partir de la plantilla CSS que te proporcionaré al final, siguiendo estas reglas:

1. **Extracción y reemplazo del color de borde:**
   - Obtén el color dominante o de acento del texture pack (por ejemplo, desde la hotbar en `widgets.png` o el marco de `inventory.png`).
   - En la plantilla CSS, busca el marcador `{{BORDER_COLOR}}` (o el valor de color en `border: 0.15rem solid ...` de `.InvenLeftSide`, `.InvenBodyRight` y `.InvenHoveredItemInfo`) y reemplázalo por ese color en formato HEX o RGBA.

2. **Reglas de integridad de la plantilla:**
   - Mantén los fondos completamente transparentes (`background: transparent`) y sin sombras (`box-shadow: none`), modificando **únicamente** el color del borde.
   - Conserva sin alterar el enlace de la imagen de fondo en `.InvenItem`, el tamaño de los slots (`3.7rem`) y los márgenes/espaciados (`gap: 0rem`).

Aquí tienes la plantilla CSS que debes usar:


.InvenLeftSide,
.InvenBodyRight,
.InvenHoveredItemInfo {
    background: transparent !important;
    border: 0.15rem solid {{BORDER_COLOR}} !important;
    box-shadow: none !important;
}

.InvenBodyRight {
    padding: 1.5rem !important;
    justify-content: flex-start !important;
}

.InvenHoveredItemInfo {
    padding: 0.5rem !important;
}

.InvenItem {
    background-image: url(https://iili.io/FvlEXqP.png);
    background-repeat: no-repeat !important;
    background-position: center !important;
    background-color: transparent !important;
    background-size: cover !important;
    image-rendering: pixelated !important;
    border: none !important;
    outline: none !important;
    border-radius: 0 !important;
    width: 3.7rem;
    height: 3.7rem;
}

.CraftableItemNotEnoughIngredients {
    opacity: 0.5;
    filter: brightness(0.5);
}

.CreativeItemSlots {
    width: auto !important;
}

.GridItemSlots,
.CreativeItemSlotsInner,
.CraftableItems {
    gap: 0rem !important;
}

