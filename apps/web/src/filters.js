export function tileUrl(base, filters = {}) {
  const url = new URL(`${base.replace(/\/+$/, "")}/trails_mvt/{z}/{x}/{y}`, window.location.href);
  for (const key of ["highway", "sac_scale"]) {
    if (filters[key]?.length) url.searchParams.set(key, filters[key].join(","));
  }
  return url.href.replaceAll("%7B", "{").replaceAll("%7D", "}");
}

export function selectedFilters() {
  return Object.fromEntries([...document.querySelectorAll(".filter")].map((field) => [
    field.dataset.filter,
    [...field.querySelectorAll("input:checked")].map((input) => input.value),
  ]));
}

export function availableFilters() {
  return Object.fromEntries([...document.querySelectorAll(".filter")].map((field) => [
    field.dataset.filter,
    [...field.querySelectorAll("input[type=checkbox]")].map((input) => input.value),
  ]));
}

export function restoreFilters(filters) {
  for (const field of document.querySelectorAll(".filter")) {
    const values = filters[field.dataset.filter];
    if (values === undefined) continue;
    for (const input of field.querySelectorAll("input[type=checkbox]")) {
      input.checked = values.includes(input.value);
    }
  }
}

export function bindFilters(map, base, onChange) {
  const fields = [...document.querySelectorAll(".filter")];
  const count = document.querySelector("#filter-count");

  function close(field) {
    field.querySelector(".filter-options").hidden = true;
    field.querySelector(".filter-toggle").setAttribute("aria-expanded", "false");
  }

  function render() {
    let total = 0;
    for (const field of fields) {
      const selected = [...field.querySelectorAll("input:checked")];
      total += selected.length;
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
    count.textContent = total ? `${total} actif${total > 1 ? "s" : ""}` : "Aucun filtre";
  }

  function update() {
    render();
    onChange();
    map.getSource("trails").setTiles([tileUrl(base, selectedFilters())]);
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
  render();
  return () => {
    for (const field of fields) {
      field.removeEventListener("click", onClick);
      field.removeEventListener("change", update);
    }
    document.removeEventListener("click", onOutsideClick);
    document.removeEventListener("keydown", onKeydown);
  };
}
