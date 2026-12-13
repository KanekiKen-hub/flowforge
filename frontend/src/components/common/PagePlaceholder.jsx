function PagePlaceholder({ title, description }) {
  return (
    <section className="page-intro">
      <span className="page-kicker">FLOWFORGE WORKSPACE</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  )
}

export default PagePlaceholder
