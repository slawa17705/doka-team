(function () {
    "use strict";

    const STORAGE_KEY = "dokaTeamMaterialsEstimate_v1";
    const EVENT_NAME = "doka:estimate-updated";
    // Активные расчёты текущего сеанса.
// Сохранённые в localStorage старые данные сами по себе
// не включаются в новую общую смету после перезагрузки.
const activeSections = new Set();

    function readStorage() {
        try {
            const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
            return data && typeof data === "object" && data.sections
                ? data
                : { sections: {} };
        } catch (error) {
            return { sections: {} };
        }
    }

    function writeStorage(data) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            window.dispatchEvent(new CustomEvent(EVENT_NAME));
            return true;
        } catch (error) {
            console.error("DOKA-TEAM: не удалось сохранить смету.", error);
            return false;
        }
    }

    function cleanText(value) {
        return String(value == null ? "" : value).trim();
    }

    function cleanNumber(value) {
        const number = Number(value);
        return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function normalize(value) {
        return cleanText(value)
            .toLowerCase()
            .replace(/ё/g, "е")
            .replace(/\s+/g, " ");
    }

    function escapeHTML(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            }[char];
        });
    }

function getSections() {
    const storedSections = readStorage().sections;
    const active = {};

    activeSections.forEach(function (id) {
        if (storedSections[id]) {
            active[id] = storedSections[id];
        }
    });

    return active;
}

    /*
     * Сохраняет результаты одного калькулятора.
     * Повторное сохранение заменяет предыдущие результаты этого раздела.
     */
    function saveSection(section) {
        if (!section || !section.id) {
            console.error("DOKA-TEAM: не указан ID раздела сметы.");
            return false;
        }

        const id = cleanText(section.id);

        const items = Array.isArray(section.items)
            ? section.items.map(function (item) {
                return {
                    name: cleanText(item.name),
                    quantity: cleanNumber(item.quantity),
                    unit: cleanText(item.unit),
                    category: cleanText(item.category || "Материалы"),
                    specification: cleanText(item.specification)
                };
            }).filter(function (item) {
                return item.name && item.quantity > 0 && item.unit;
            })
            : [];

        const data = readStorage();

data.sections[id] = {
    id: id,
    title: cleanText(section.title || id),
    updatedAt: new Date().toISOString(),
    items: items
};

// Раздел включается в текущую смету только после передачи расчёта.
activeSections.add(id);

return writeStorage(data);
    }

function removeSection(id) {
    const data = readStorage();
    const sectionId = cleanText(id);

    activeSections.delete(sectionId);
    delete data.sections[sectionId];

    return writeStorage(data);
}

function clearAll() {
    activeSections.clear();

    return writeStorage({ sections: {} });
}

    /*
     * Объединяем только одинаковые материалы:
     * название + единица измерения + характеристика.
     */
    function getAggregated() {
        const sections = getSections();
        const grouped = {};

        Object.values(sections).forEach(function (section) {
            (section.items || []).forEach(function (item) {
                const key = [
                    normalize(item.name),
                    normalize(item.unit),
                    normalize(item.specification)
                ].join("|");

                if (!grouped[key]) {
                    grouped[key] = {
                        name: item.name,
                        quantity: 0,
                        unit: item.unit,
                        category: item.category,
                        specification: item.specification,
                        sections: []
                    };
                }

                grouped[key].quantity += item.quantity;

                if (!grouped[key].sections.includes(section.title)) {
                    grouped[key].sections.push(section.title);
                }
            });
        });

        return Object.values(grouped).sort(function (a, b) {
            return a.category.localeCompare(b.category, "ru");
        });
    }

    function formatQuantity(value) {
        return new Intl.NumberFormat("ru-RU", {
            maximumFractionDigits: 2
        }).format(value);
    }


function renderSummary() {
    const container = document.getElementById("doka-estimate-summary");
    if (!container) return;

    // Запоминаем раскрытые разделы по их ID.
    // При обновлении сметы их состояние сохранится.
    const openSections = new Set(
        Array.from(
            container.querySelectorAll("details.doka-estimate-section[open]")
        ).map(function (section) {
            return section.dataset.sectionId;
        })
    );

    const sections = Object.values(getSections());
    const materials = getAggregated();

    const totalPositions = sections.reduce(function (sum, section) {
        return sum + (section.items || []).length;
    }, 0);

    // Каждый калькулятор — отдельная раскрывающаяся строка.
    const sectionHTML = sections.length
        ? sections.map(function (section) {
            const items = section.items || [];
            const isOpen = openSections.has(section.id);

            const rows = items.map(function (item) {
                return `
                    <tr>
                        <td>
                            <strong>${escapeHTML(item.name)}</strong>
                            ${item.specification
                                ? `<small>${escapeHTML(item.specification)}</small>`
                                : ""}
                        </td>
                        <td>${formatQuantity(item.quantity)}</td>
                        <td>${escapeHTML(item.unit)}</td>
                    </tr>
                `;
            }).join("");

            return `
                <details
                    class="doka-estimate-section"
                    data-section-id="${escapeHTML(section.id)}"
                    ${isOpen ? "open" : ""}>

                    <summary class="doka-estimate-section-summary">
                        <div class="doka-estimate-section-title">
                            <strong>${escapeHTML(section.title)}</strong>
                            <small>${items.length} позиций</small>
                        </div>
                        <span class="doka-estimate-section-toggle"
                              aria-hidden="true"></span>
                    </summary>

                    <div class="doka-estimate-section-content">

                        <div class="doka-estimate-section-heading">
                            <strong>Материалы раздела</strong>

                            <button
                                type="button"
                                class="doka-estimate-remove"
                                data-remove-section="${escapeHTML(section.id)}"
                                aria-label="Удалить раздел ${escapeHTML(section.title)}">
                                Удалить раздел
                            </button>
                        </div>

                        <div class="doka-estimate-table-wrap">
                            <table class="doka-estimate-table">
                                <thead>
                                    <tr>
                                        <th>Материал</th>
                                        <th>Количество</th>
                                        <th>Ед.</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${rows}
                                </tbody>
                            </table>
                        </div>

                    </div>
                </details>
            `;
        }).join("")
        : `
<p class="doka-estimate-empty">
    Пока нет активных расчётов. Выполните расчёт в нужном калькуляторе
    и передайте его в общую смету.
</p>
        `;

    // Общий объединённый список материалов.
    const materialsHTML = materials.length
        ? `
            <div class="doka-estimate-table-wrap">
                <table class="doka-estimate-table">
                    <thead>
                        <tr>
                            <th>Материал</th>
                            <th>Количество</th>
                            <th>Ед.</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${materials.map(function (item) {
                            return `
                                <tr>
                                    <td>
                                        <strong>${escapeHTML(item.name)}</strong>
                                        ${item.specification
                                            ? `<small>${escapeHTML(item.specification)}</small>`
                                            : ""}
                                        <small>${escapeHTML(item.category)}</small>
                                    </td>
                                    <td>${formatQuantity(item.quantity)}</td>
                                    <td>${escapeHTML(item.unit)}</td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
        `
        : `
            <p class="doka-estimate-empty">
                Список материалов появится после сохранения первого расчёта.
            </p>
        `;

    // Общая смета всегда видна.
    // Раскрываются только отдельные разделы.
    container.innerHTML = `
        <div class="doka-estimate">

            <div class="doka-estimate-summary">
                <div class="doka-estimate-summary-text">
                    <h2>Общая смета черновых материалов</h2>
                    <p>
                        ${sections.length} разделов ·
                        ${totalPositions} позиций в расчётах ·
                        ${materials.length} материалов в сводном списке
                    </p>
                </div>
            </div>

            <div class="doka-estimate-content">

                <div class="doka-estimate-heading">
                    <p>Сводный список материалов из всех калькуляторов</p>

                    <button
                        type="button"
                        class="doka-estimate-clear">
                        Очистить смету
                    </button>
                </div>

                <div class="doka-estimate-subheading">
                    Расчёты по разделам
                </div>

                <div class="doka-estimate-sections">
                    ${sectionHTML}
                </div>

                <div class="doka-estimate-subheading">
                    Общий список материалов
                </div>

                ${materialsHTML}

            </div>
        </div>
    `;

    addStyles();
}



function addStyles() {
    if (document.getElementById("doka-estimate-styles")) return;

    const style = document.createElement("style");
    style.id = "doka-estimate-styles";

    style.textContent = `
        .doka-estimate {
            margin: 35px auto;
            max-width: 1100px;
            color: #fff;
            background: #171717;
            border: 1px solid rgba(201, 164, 92, .4);
            border-radius: 12px;
            overflow: hidden;
        }

        /* Заголовок закрытой сметы */

        .doka-estimate-summary {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 20px;
            padding: 22px 25px;
            cursor: pointer;
            list-style: none;
            transition: background .2s ease;
        }

        .doka-estimate-summary::-webkit-details-marker {
            display: none;
        }

        .doka-estimate-summary:hover {
            background: rgba(214, 179, 106, .06);
        }

        .doka-estimate-summary-text h2 {
            margin: 0 0 8px;
            color: #d6b36a;
            font-size: 22px;
        }

        .doka-estimate-summary-text p {
            margin: 0;
            color: #aaa;
            font-size: 13px;
            line-height: 1.5;
        }

        /* Стрелка раскрытия */

        .doka-estimate-toggle {
            flex: 0 0 12px;
            width: 12px;
            height: 12px;
            border-right: 2px solid #d6b36a;
            border-bottom: 2px solid #d6b36a;
            transform: rotate(45deg);
            transition: transform .2s ease;
            margin: -6px 5px 0 0;
        }

        .doka-estimate[open] .doka-estimate-toggle {
            transform: rotate(225deg);
            margin-top: 6px;
        }

        /* Внутреннее содержимое */

        .doka-estimate-content {
            padding: 0 25px 25px;
            border-top: 1px solid rgba(201, 164, 92, .2);
        }

        .doka-estimate-heading {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 15px;
            flex-wrap: wrap;
            padding: 18px 0;
        }

        .doka-estimate-heading p {
            margin: 0;
            color: #aaa;
            font-size: 14px;
        }

        .doka-estimate-subheading {
            margin: 22px 0 12px;
            padding-bottom: 9px;
            color: #d6b36a;
            font-size: 17px;
            font-weight: 600;
            border-bottom: 1px solid rgba(214, 179, 106, .2);
        }

        /* Разделы расчётов */

        .doka-estimate-sections {
            display: grid;
            gap: 12px;
        }

        .doka-estimate-section {
            padding: 15px;
            background: #202020;
            border: 1px solid #383838;
            border-radius: 8px;
        }

        
/* Независимое раскрытие каждого раздела */

.doka-estimate-section {
    padding: 0;
    overflow: hidden;
}

.doka-estimate-section-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    padding: 17px;
    cursor: pointer;
    list-style: none;
    transition: background .2s ease;
}

.doka-estimate-section-summary::-webkit-details-marker {
    display: none;
}
.doka-estimate-section:not([open]) > .doka-estimate-section-content {
    display: none;
}

.doka-estimate-section[open] > .doka-estimate-section-content {
    display: block;
}
.doka-estimate-section-summary:hover {
    background: rgba(214, 179, 106, .07);
}

.doka-estimate-section-title strong,
.doka-estimate-section-title small {
    display: block;
}

.doka-estimate-section-title strong {
    color: #d6b36a;
    font-size: 15px;
}

.doka-estimate-section-title small {
    margin-top: 5px;
    color: #999;
    font-size: 12px;
}

.doka-estimate-section-toggle {
    flex: 0 0 10px;
    width: 10px;
    height: 10px;
    border-right: 2px solid #d6b36a;
    border-bottom: 2px solid #d6b36a;
    transform: rotate(45deg);
    transition: transform .2s ease;
    margin-top: -5px;
}

.doka-estimate-section[open] .doka-estimate-section-toggle {
    transform: rotate(225deg);
    margin-top: 5px;
}

.doka-estimate-section-content {
    padding: 0 17px 17px;
    border-top: 1px solid #383838;
}

.doka-estimate-section-heading {
    padding-top: 14px;
}

.doka-estimate-section-heading strong {
    color: #aaa;
    font-size: 13px;
}


        .doka-estimate-section-heading {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 15px;
            margin-bottom: 12px;
        }

        .doka-estimate-section-heading strong,
        .doka-estimate-section-heading small {
            display: block;
        }

        .doka-estimate-section-heading strong {
            color: #fff;
            font-size: 15px;
        }

        .doka-estimate-section-heading small {
            margin-top: 5px;
            color: #999;
            font-size: 12px;
        }

        /* Кнопки */

        .doka-estimate button {
            flex-shrink: 0;
            padding: 9px 13px;
            color: #d6b36a;
            background: transparent;
            border: 1px solid #8e713d;
            border-radius: 5px;
            cursor: pointer;
            font: inherit;
            font-size: 13px;
            transition: background .2s ease;
        }

        .doka-estimate button:hover {
            background: rgba(214, 179, 106, .12);
        }

        /* Таблицы */

        .doka-estimate-table-wrap {
            width: 100%;
            overflow-x: auto;
        }

        .doka-estimate-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 14px;
        }

        .doka-estimate-table th,
        .doka-estimate-table td {
            padding: 12px 10px;
            text-align: left;
            border-bottom: 1px solid #383838;
        }

        .doka-estimate-table th {
            color: #d6b36a;
            font-weight: 600;
            white-space: nowrap;
        }

        .doka-estimate-table td {
            color: #eee;
        }

        .doka-estimate-table td small {
            display: block;
            margin-top: 4px;
            color: #999;
            font-size: 12px;
        }

        /* Пустая смета */

        .doka-estimate-empty {
            padding: 15px;
            color: #999;
            background: #222;
            border-radius: 7px;
            line-height: 1.6;
        }

        /* Мобильная версия */

        @media (max-width: 600px) {
            .doka-estimate-summary {
                padding: 17px;
            }

            .doka-estimate-summary-text h2 {
                font-size: 18px;
            }

            .doka-estimate-summary-text p {
                font-size: 12px;
            }

            .doka-estimate-content {
                padding: 0 15px 18px;
            }

            .doka-estimate-section {
                padding: 11px;
            }

            .doka-estimate-section-heading strong {
                font-size: 13px;
            }

            .doka-estimate-table {
                font-size: 12px;
                min-width: 420px;
            }

            .doka-estimate-table th,
            .doka-estimate-table td {
                padding: 10px 7px;
            }
        }
    `;

    document.head.appendChild(style);
}

    function refresh() {
        renderSummary();
    }

    document.addEventListener("click", function (event) {
        const removeButton = event.target.closest("[data-remove-section]");

        if (removeButton) {
            const id = removeButton.getAttribute("data-remove-section");
            removeSection(id);
            return;
        }

        const clearButton = event.target.closest(".doka-estimate-clear");

        if (clearButton) {
            if (window.confirm("Удалить все расчёты и очистить общую смету?")) {
                clearAll();
            }
        }
    });

    window.addEventListener(EVENT_NAME, renderSummary);

    window.DOKAEstimate = {
        saveSection: saveSection,
        removeSection: removeSection,
        clearAll: clearAll,
        getSections: getSections,
        getAggregated: getAggregated,
        refresh: refresh,
        storageKey: STORAGE_KEY
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderSummary);
    } else {
        renderSummary();
    }
})();
