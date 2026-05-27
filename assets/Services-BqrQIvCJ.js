import { a as interop } from "./rolldown-runtime-BYbx6iT9.js";
import { H as Link } from "./vendor-ihxdBzdH.js";
import { L as jsxRuntime, z as reactRuntime } from "./ui-components-wlpZOuA9.js";
import { t as useSiteData } from "./index-CD6dfjQL.js";

const React = interop(reactRuntime(), 1);
const { jsx, jsxs } = jsxRuntime();

function ServicesPage() {
  const { images, services, categories, deals, settings } = useSiteData();
  const [activeTab, setActiveTab] = React.useState("services");

  const groupedServices = categories
    .map((category) => ({
      ...category,
      items: services.filter((service) => service.category === category.name),
    }))
    .filter((category) => category.items.length > 0);

  const uncategorized = services.filter(
    (service) => !categories.some((category) => category.name === service.category),
  );

  if (uncategorized.length > 0) {
    groupedServices.push({
      id: "uncategorized",
      name: "Other Services",
      description: "Additional grooming services",
      items: uncategorized,
    });
  }

  return jsxs("div", {
    className: "w-full flex flex-col pt-24 lg:pt-28",
    children: [
      jsxs("section", {
        className:
          "relative h-[40vh] min-h-[300px] w-full flex items-center justify-center overflow-hidden",
        children: [
          jsx("div", {
            className: "absolute inset-0 z-0 bg-cover bg-center bg-no-repeat",
            style: { backgroundImage: `url(${images.services_header})` },
          }),
          jsx("div", {
            className: "absolute inset-0 z-10 bg-background/80 backdrop-blur-sm",
          }),
          jsxs("div", {
            className: "container relative z-20 mx-auto px-6 text-center",
            children: [
              jsx("h1", {
                className:
                  "font-serif text-4xl md:text-5xl lg:text-6xl font-bold text-foreground mb-4",
                children: "Our Services",
              }),
              jsx("div", { className: "w-24 h-1 bg-primary mx-auto" }),
            ],
          }),
        ],
      }),
      jsx("section", {
        className: "bg-card border-t border-border",
        children: jsxs("div", {
          className: "container mx-auto px-4 sm:px-6 py-12",
          children: [
            jsxs("div", {
              className: "flex gap-3 mb-10 justify-center",
              children: [
                jsx("button", {
                  type: "button",
                  onClick: () => setActiveTab("services"),
                  className:
                    "px-8 py-3 rounded text-sm font-bold border transition-all duration-200 " +
                    (activeTab === "services"
                      ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20"
                      : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"),
                  children: "Service Menu",
                }),
                jsx("button", {
                  type: "button",
                  onClick: () => setActiveTab("deals"),
                  className:
                    "px-8 py-3 rounded text-sm font-bold border transition-all duration-200 " +
                    (activeTab === "deals"
                      ? "bg-primary text-primary-foreground border-primary shadow-lg shadow-primary/20"
                      : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"),
                  children: "Deals",
                }),
              ],
            }),
            activeTab === "services" &&
              jsxs("div", {
                children: [
                  jsxs("div", {
                    className: "text-center mb-10",
                    children: [
                      jsx("h2", {
                        className: "font-serif text-3xl font-bold mb-2",
                        children: "Service Menu",
                      }),
                      jsx("p", {
                        className: "text-muted-foreground text-sm",
                        children: "Expert grooming tailored to your style",
                      }),
                    ],
                  }),
                  jsx("div", {
                    className: "flex gap-5 overflow-x-auto pb-4 snap-x",
                    style: { scrollbarWidth: "thin" },
                    children: groupedServices.map((category) =>
                      jsxs(
                        "article",
                        {
                          className:
                            "flex-shrink-0 w-[86vw] sm:w-80 lg:w-96 bg-background border border-border rounded overflow-hidden snap-start",
                          children: [
                            jsxs("div", {
                              className: "px-5 py-4 border-b border-border bg-card",
                              children: [
                                jsx("h3", {
                                  className:
                                    "font-serif font-bold text-lg text-primary leading-tight",
                                  children: category.name,
                                }),
                                jsx("p", {
                                  className:
                                    "text-xs text-muted-foreground leading-tight mt-1",
                                  children: category.description,
                                }),
                              ],
                            }),
                            jsx("div", {
                              className: "divide-y divide-border/50",
                              children: category.items.map((service) =>
                                jsxs(
                                  "div",
                                  {
                                    className:
                                      "flex items-start justify-between px-5 py-4 gap-4 hover:bg-card/60 transition-colors",
                                    children: [
                                      jsxs("div", {
                                        className: "min-w-0",
                                        children: [
                                          jsx("p", {
                                            className:
                                              "font-semibold text-sm text-foreground",
                                            children: service.name,
                                          }),
                                          jsx("p", {
                                            className:
                                              "text-xs text-muted-foreground mt-0.5",
                                            children: service.description,
                                          }),
                                        ],
                                      }),
                                      jsxs("span", {
                                        className:
                                          "font-serif font-bold text-primary whitespace-nowrap text-sm shrink-0",
                                        children: ["Rs. ", service.price],
                                      }),
                                    ],
                                  },
                                  service.id,
                                ),
                              ),
                            }),
                          ],
                        },
                        category.id,
                      ),
                    ),
                  }),
                ],
              }),
            activeTab === "deals" &&
              jsxs("div", {
                children: [
                  jsxs("div", {
                    className: "text-center mb-10",
                    children: [
                      jsx("h2", {
                        className: "font-serif text-3xl font-bold mb-2",
                        children: "Special Deals",
                      }),
                      jsx("p", {
                        className: "text-muted-foreground text-sm",
                        children: "Curated packages for the complete experience",
                      }),
                    ],
                  }),
                  deals.length === 0
                    ? jsx("div", {
                        className:
                          "text-center py-12 border border-dashed border-border rounded text-muted-foreground",
                        children: "No deals available at the moment. Check back soon.",
                      })
                    : jsx("div", {
                        className: "flex gap-5 overflow-x-auto pb-4 snap-x",
                        style: { scrollbarWidth: "thin" },
                        children: deals.map((deal) =>
                          jsxs(
                            "article",
                            {
                              className:
                                "flex-shrink-0 w-[86vw] sm:w-80 lg:w-96 bg-background border border-border rounded overflow-hidden snap-start",
                              children: [
                                deal.image &&
                                  jsx("div", {
                                    className: "aspect-video overflow-hidden bg-card",
                                    children: jsx("img", {
                                      src: deal.image,
                                      alt: deal.name,
                                      className: "w-full h-full object-cover",
                                    }),
                                  }),
                                jsxs("div", {
                                  className: "px-5 py-5",
                                  children: [
                                    deal.tag &&
                                      jsx("span", {
                                        className:
                                          "inline-flex items-center text-xs font-bold px-2.5 py-1 rounded border border-primary/30 text-primary bg-primary/10 mb-3",
                                        children: deal.tag,
                                      }),
                                    jsx("h3", {
                                      className:
                                        "font-serif font-bold text-xl text-foreground mb-1 leading-snug",
                                      children: deal.name,
                                    }),
                                    jsxs("p", {
                                      className:
                                        "font-serif font-bold text-2xl text-primary mb-4",
                                      children: ["Rs. ", deal.price],
                                    }),
                                    jsxs("div", {
                                      className: "space-y-2",
                                      children: [
                                        jsx("p", {
                                          className:
                                            "text-xs text-muted-foreground font-semibold uppercase tracking-wider",
                                          children: "Includes",
                                        }),
                                        deal.includes.map((item, index) =>
                                          jsxs(
                                            "div",
                                            {
                                              className:
                                                "flex items-center gap-2 text-sm text-muted-foreground",
                                              children: [
                                                jsx("span", {
                                                  className:
                                                    "h-1.5 w-1.5 rounded-full bg-primary shrink-0",
                                                }),
                                                jsx("span", { children: item }),
                                              ],
                                            },
                                            index,
                                          ),
                                        ),
                                      ],
                                    }),
                                  ],
                                }),
                              ],
                            },
                            deal.id,
                          ),
                        ),
                      }),
                ],
              }),
          ],
        }),
      }),
      jsx("section", {
        className: "bg-primary py-16",
        children: jsxs("div", {
          className: "container mx-auto px-6 text-center",
          children: [
            jsx("h2", {
              className:
                "font-serif text-3xl md:text-4xl font-bold text-primary-foreground mb-4",
              children: "Walk in or book ahead - we're ready for you.",
            }),
            jsx("p", {
              className: "text-primary-foreground/80 mb-8 max-w-2xl mx-auto",
              children: "Experience the finest grooming in Karachi. Drop by or reach out anytime.",
            }),
            jsx(Link, {
              href: "/appointment",
              className:
                "inline-flex h-12 items-center justify-center rounded bg-background px-8 text-sm font-bold text-foreground hover:bg-background/90 transition-colors shadow-lg shadow-black/20",
              children: settings.heroCtaText || "Book Now",
            }),
          ],
        }),
      }),
    ],
  });
}

export { ServicesPage as default };
