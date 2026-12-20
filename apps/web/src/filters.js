export function tileUrl(base, filters = {}) {
  const url = new URL(`${base.replace(/\/+$/, "")}/trails_mvt/{z}/{x}/{y}`, window.location.href);
  for (const key of ["highway", "sac_scale"]) {
    if (filters[key]?.length) url.searchParams.set(key, filters[key].join(","));
  }
  return url.href.replaceAll("%7B", "{").replaceAll("%7D", "}");
}

export function bindFilters(map, base, onChange) {
  const fields = [...document.querySelectorAll(".filter")];

  function close(field) {
    field.querySelector(".filter-options").hidden = true;
    field.querySelector(".filter-toggle").setAttribute("aria-expanded", "false");
  }

  function update() {
    const filters = {};
    for (const field of fields) {
      const selected = [...field.querySelectorAll("input:checked")];
      filters[field.dataset.filter] = selected.map((input) => input.value);
      const chips = field.querySelector(".filter-chips");
      chips.replaceChildren(...selected.map((input) => {
        const label = input.parentElement.textContent.trim();
        const chip = document.createElement("span");
        chip.className = "filter-chip";
        const text = document.createElement("span");
        text.textContent = label;
        const cross = document.createElement("button");
        cross.type = "button";
        cross.className = "chip-remove";
        cross.dataset.value = input.value;
        cross.setAttribute("aria-label", `Retirer ${label}`);
        cross.textContent = "×";
        chip.append(text, cross);
        return chip;
      }));
      field.classList.toggle("has-selection", selected.length > 0);
    }
    onChange();
    map.getSource("trails").setTiles([tileUrl(base, filters)]);
  }

  function onClick(event) {
    const field = event.currentTarget;
    const remove = event.target.closest(".chip-remove");
    if (remove) {
      const input = [...field.querySelectorAll("input")].find((item) => item.value === remove.dataset.value);
      input.checked = false;
      update();
      field.querySelector(".filter-toggle").focus();
    } else if (event.target.closest(".filter-control")) {
      const toggle = field.querySelector(".filter-toggle");
      const opening = toggle.getAttribute("aria-expanded") !== "true";
      fields.forEach(close);
      if (opening) {
        field.querySelector(".filter-options").hidden = false;
        toggle.setAttribute("aria-expanded", "true");
      }
    }
  }

  function onOutsideClick(event) {
    const path = event.composedPath();
    if (!fields.some((field) => path.includes(field))) fields.forEach(close);
  }

  function onKeydown(event) {
    if (event.key !== "Escape") return;
    const open = fields.find((field) => !field.querySelector(".filter-options").hidden);
    if (open) {
      close(open);
      open.querySelector(".filter-toggle").focus();
    }
  }

  for (const field of fields) {
    field.addEventListener("click", onClick);
    field.addEventListener("change", update);
  }
  document.addEventListener("click", onOutsideClick);
  document.addEventListener("keydown", onKeydown);
  return () => {
    for (const field of fields) {
      field.removeEventListener("click", onClick);
      field.removeEventListener("change", update);
    }
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onKeydown);
  };
}
